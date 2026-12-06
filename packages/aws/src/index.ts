// The AWS stores: Secrets Manager (aws-sm://) and SSM Parameter Store (aws-ssm://). The
// credentials come from the default AWS chain: env vars, the profile, SSO, or the role of the
// task or the instance. `describe` reads metadata only (DescribeSecret, DescribeParameters), so
// a watcher needs no kms:Decrypt.
import {
  BatchGetSecretValueCommand,
  DescribeSecretCommand,
  GetSecretValueCommand,
  SecretsManagerClient,
} from '@aws-sdk/client-secrets-manager'
import { DescribeParametersCommand, GetParametersCommand, SSMClient } from '@aws-sdk/client-ssm'
import type {
  AwsSmReference,
  AwsSsmReference,
  Description,
  DoctorCheck,
  Provider,
  ProviderContext,
  Reference,
  Resolution,
  StoreError,
} from '@till-ts/core'
import { groupBy, jsonField, mapLimit, storeError } from '@till-ts/core'

/** The part of an AWS SDK client that Till uses. A test gives a fake. */
export interface AwsClient {
  send(command: unknown): Promise<unknown>
}

export interface AwsOptions {
  /** Makes the client for a region and a profile. Default: the AWS SDK client. */
  secretsManager?: (config: { region?: string; profile?: string }) => AwsClient
  ssm?: (config: { region?: string; profile?: string }) => AwsClient
  concurrency?: number
}

/** The store error for an AWS SDK error. Only the name of the error is used, not its text. */
export function awsError(error: unknown, what: string): StoreError {
  const name = (error as { name?: string })?.name ?? 'Error'
  if (name === 'ResourceNotFoundException' || name === 'ParameterNotFound')
    return storeError('not_found', `${what} is not found`)
  if (name === 'AccessDeniedException' || name === 'AccessDenied' || name === 'DecryptionFailure')
    return storeError('access_denied', `${name}: ${what}`)
  if (
    [
      'CredentialsProviderError',
      'ExpiredTokenException',
      'UnrecognizedClientException',
      'InvalidSignatureException',
      'ExpiredToken',
      'TokenRefreshRequired',
    ].includes(name)
  )
    return storeError(
      'unauthenticated',
      `no valid AWS credentials (${name}). Sign in, for example with \`aws sso login\``,
    )
  return storeError('unavailable', `AWS failed for ${what} (${name})`)
}

function config(context: ProviderContext) {
  return {
    ...(context.aws?.region ? { region: context.aws.region } : {}),
    ...(context.aws?.profile ? { profile: context.aws.profile } : {}),
  }
}

type SmRef = AwsSmReference & { raw: string }
type SsmRef = AwsSsmReference & { raw: string }

interface SecretValue {
  ARN?: string
  Name?: string
  VersionId?: string
  SecretString?: string
  SecretBinary?: Uint8Array
}

const BATCH = 20

function valueOf(secret: SecretValue): string {
  if (secret.SecretString !== undefined) return secret.SecretString
  return secret.SecretBinary ? new TextDecoder().decode(secret.SecretBinary) : ''
}

function finish(ref: SmRef, secret: SecretValue): Resolution {
  const version = secret.VersionId ?? ''
  if (ref.jsonKey === null) return { ok: true, value: valueOf(secret), version }
  const field = jsonField(valueOf(secret), ref.jsonKey, `secret "${ref.secretId}"`)
  return field.ok ? { ...field, version } : field
}

/** AWS Secrets Manager: `aws-sm://<secret-id>[#<json-key>][@<stage>]`. */
export function awsSecretsManager(options: AwsOptions = {}): Provider {
  const make = options.secretsManager ?? (c => new SecretsManagerClient(c) as AwsClient)
  const concurrency = options.concurrency ?? 4

  async function resolve(references: Reference[], context: ProviderContext) {
    const client = make(config(context))
    const refs = references as SmRef[]
    const out = new Map<string, Resolution>()
    const secrets = new Map<string, SecretValue | StoreError>()

    // The current versions: BatchGetSecretValue, 20 secrets for each call.
    const current = [...new Set(refs.filter(r => r.stage === null).map(r => r.secretId))]
    for (let i = 0; i < current.length; i += BATCH) {
      const ids = current.slice(i, i + BATCH)
      try {
        const result = (await client.send(
          new BatchGetSecretValueCommand({ SecretIdList: ids }),
        )) as {
          SecretValues?: SecretValue[]
          Errors?: { SecretId?: string; ErrorCode?: string }[]
        }
        for (const id of ids) {
          const found = result.SecretValues?.find(s => s.Name === id || s.ARN === id)
          const failed = result.Errors?.find(e => e.SecretId === id)
          if (found) secrets.set(id, found)
          else
            secrets.set(
              id,
              awsError(
                { name: failed?.ErrorCode ?? 'ResourceNotFoundException' },
                `secret "${id}"`,
              ),
            )
        }
      } catch (error) {
        for (const id of ids) secrets.set(id, awsError(error, `secret "${id}"`))
      }
    }

    // A version stage needs GetSecretValue for each secret and stage.
    const staged = [
      ...groupBy(
        refs.filter(r => r.stage !== null),
        r => `${r.secretId}@${r.stage}`,
      ).values(),
    ]
    await mapLimit(staged, concurrency, async group => {
      const { secretId, stage } = group[0]!
      try {
        const result = (await client.send(
          new GetSecretValueCommand({ SecretId: secretId, VersionStage: stage! }),
        )) as SecretValue
        secrets.set(`${secretId}@${stage}`, result)
      } catch (error) {
        secrets.set(
          `${secretId}@${stage}`,
          awsError(error, `secret "${secretId}" at stage ${stage}`),
        )
      }
    })

    for (const ref of refs) {
      const got = secrets.get(ref.stage === null ? ref.secretId : `${ref.secretId}@${ref.stage}`)!
      out.set(ref.raw, 'code' in got ? { ok: false, error: got } : finish(ref, got))
    }
    return out
  }

  async function describe(references: Reference[], context: ProviderContext) {
    const client = make(config(context))
    const refs = references as SmRef[]
    const out = new Map<string, Description>()
    const groups = groupBy(refs, r => r.secretId)
    await mapLimit([...groups.entries()], concurrency, async ([secretId, members]) => {
      let stages: Record<string, string[]> | undefined
      let failure: StoreError | undefined
      try {
        const result = (await client.send(new DescribeSecretCommand({ SecretId: secretId }))) as {
          VersionIdsToStages?: Record<string, string[]>
        }
        stages = result.VersionIdsToStages ?? {}
      } catch (error) {
        failure = awsError(error, `secret "${secretId}"`)
      }
      for (const ref of members) {
        if (failure) {
          out.set(ref.raw, { ok: false, error: failure })
          continue
        }
        const stage = ref.stage ?? 'AWSCURRENT'
        const version = Object.entries(stages!).find(([, s]) => s.includes(stage))?.[0]
        out.set(
          ref.raw,
          version
            ? { ok: true, version }
            : {
                ok: false,
                error: storeError(
                  'not_found',
                  `secret "${secretId}" has no version at stage ${stage}`,
                ),
              },
        )
      }
    })
    return out
  }

  return {
    scheme: 'aws-sm',
    name: 'AWS Secrets Manager',
    resolve,
    describe,
    async doctor(context): Promise<DoctorCheck[]> {
      return doctorAws(context)
    },
  }
}

const SSM_BATCH = 10

/** AWS SSM Parameter Store: `aws-ssm:///<parameter-name>`. */
export function awsSsm(options: AwsOptions = {}): Provider {
  const make = options.ssm ?? (c => new SSMClient(c) as AwsClient)

  async function resolve(references: Reference[], context: ProviderContext) {
    const client = make(config(context))
    const refs = references as SsmRef[]
    const names = [...new Set(refs.map(r => r.name))]
    const found = new Map<string, Resolution>()
    for (let i = 0; i < names.length; i += SSM_BATCH) {
      const batch = names.slice(i, i + SSM_BATCH)
      try {
        const result = (await client.send(
          new GetParametersCommand({ Names: batch, WithDecryption: true }),
        )) as {
          Parameters?: { Name?: string; ARN?: string; Value?: string; Version?: number }[]
        }
        for (const name of batch) {
          const p = result.Parameters?.find(x => x.Name === name || x.ARN === name)
          found.set(
            name,
            p
              ? { ok: true, value: p.Value ?? '', version: String(p.Version ?? '') }
              : { ok: false, error: storeError('not_found', `parameter "${name}" is not found`) },
          )
        }
      } catch (error) {
        for (const name of batch)
          found.set(name, { ok: false, error: awsError(error, `ssm:GetParameters on ${name}`) })
      }
    }
    return new Map(refs.map(r => [r.raw, found.get(r.name)!]))
  }

  async function describe(references: Reference[], context: ProviderContext) {
    const client = make(config(context))
    const refs = references as SsmRef[]
    const names = [...new Set(refs.map(r => r.name))]
    const found = new Map<string, Description>()
    for (let i = 0; i < names.length; i += SSM_BATCH) {
      const batch = names.slice(i, i + SSM_BATCH)
      try {
        let token: string | undefined
        const seen = new Map<string, number>()
        do {
          const result = (await client.send(
            new DescribeParametersCommand({
              ParameterFilters: [{ Key: 'Name', Option: 'Equals', Values: batch }],
              MaxResults: 50,
              ...(token ? { NextToken: token } : {}),
            }),
          )) as { Parameters?: { Name?: string; Version?: number }[]; NextToken?: string }
          for (const p of result.Parameters ?? []) if (p.Name) seen.set(p.Name, p.Version ?? 0)
          token = result.NextToken
        } while (token)
        for (const name of batch)
          found.set(
            name,
            seen.has(name)
              ? { ok: true, version: String(seen.get(name)) }
              : { ok: false, error: storeError('not_found', `parameter "${name}" is not found`) },
          )
      } catch (error) {
        for (const name of batch)
          found.set(name, {
            ok: false,
            error: awsError(error, `ssm:DescribeParameters on ${name}`),
          })
      }
    }
    return new Map(refs.map(r => [r.raw, found.get(r.name)!]))
  }

  return {
    scheme: 'aws-ssm',
    name: 'AWS SSM',
    resolve,
    describe,
    async doctor(context): Promise<DoctorCheck[]> {
      return doctorAws(context)
    },
  }
}

async function doctorAws(context: ProviderContext): Promise<DoctorCheck[]> {
  try {
    const { STSClient, GetCallerIdentityCommand } = await import('@aws-sdk/client-sts')
    const sts = new STSClient(config(context))
    const id = (await sts.send(new GetCallerIdentityCommand({}))) as { Arn?: string }
    return [{ ok: true, label: `AWS credentials: ${id.Arn ?? 'found'}` }]
  } catch (error) {
    const name = (error as { name?: string })?.name ?? 'Error'
    return [
      {
        ok: false,
        label: `AWS credentials: not found (${name})`,
        hint: 'Sign in with `aws sso login`, set AWS_PROFILE, or run with a role',
      },
    ]
  }
}

export const secretsManager: Provider = awsSecretsManager()
export const ssm: Provider = awsSsm()
