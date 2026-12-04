import { describe, expect, it } from 'vitest'

import type { Reference } from '@till-ts/core'
import { parseReference } from '@till-ts/core'

import type { AwsClient } from '../src/index.js'
import { awsError, awsSecretsManager, awsSsm } from '../src/index.js'

const refs = (...raws: string[]): Reference[] => raws.map(parseReference)
const ctx = { environment: 'production', env: {}, aws: { region: 'us-east-1' } }

/** A fake client: answers each command by its class name, and logs it. */
function fakeClient(answer: (name: string, input: Record<string, unknown>) => unknown) {
  const calls: { name: string; input: Record<string, unknown> }[] = []
  const configs: unknown[] = []
  const client: AwsClient = {
    async send(command) {
      const c = command as { constructor: { name: string }; input: Record<string, unknown> }
      calls.push({ name: c.constructor.name, input: c.input })
      const result = answer(c.constructor.name, c.input)
      if (result instanceof Error) throw result
      return result
    },
  }
  return { client, calls, configs, make: (config: unknown) => (configs.push(config), client) }
}

const named = (name: string) => Object.assign(new Error('the text of AWS'), { name })

describe('AWS Secrets Manager', () => {
  it('reads the current versions with BatchGetSecretValue and reads JSON fields', async () => {
    const fake = fakeClient(() => ({
      SecretValues: [
        {
          Name: 'acme/production/app',
          VersionId: 'v-1',
          SecretString: JSON.stringify({ database_url: 'postgres://db/acme', port: 5432 }),
        },
      ],
      Errors: [{ SecretId: 'acme/gone', ErrorCode: 'ResourceNotFoundException' }],
    }))
    const result = await awsSecretsManager({ secretsManager: fake.make }).resolve(
      refs(
        'aws-sm://acme/production/app#database_url',
        'aws-sm://acme/production/app#port',
        'aws-sm://acme/production/app#nope',
        'aws-sm://acme/gone',
      ),
      ctx,
    )
    expect(fake.calls).toEqual([
      {
        name: 'BatchGetSecretValueCommand',
        input: { SecretIdList: ['acme/production/app', 'acme/gone'] },
      },
    ])
    expect(fake.configs).toEqual([{ region: 'us-east-1' }])
    expect(result.get('aws-sm://acme/production/app#database_url')).toEqual({
      ok: true,
      value: 'postgres://db/acme',
      version: 'v-1',
    })
    expect(result.get('aws-sm://acme/production/app#port')).toMatchObject({ value: '5432' })
    expect(result.get('aws-sm://acme/production/app#nope')).toMatchObject({
      ok: false,
      error: { code: 'not_found' },
    })
    expect(result.get('aws-sm://acme/gone')).toEqual({
      ok: false,
      error: { code: 'not_found', message: 'secret "acme/gone" is not found' },
    })
  })

  it('reads a stage with GetSecretValue', async () => {
    const fake = fakeClient(() => ({ Name: 'acme/app', VersionId: 'v-0', SecretString: 'old' }))
    const result = await awsSecretsManager({ secretsManager: fake.make }).resolve(
      refs('aws-sm://acme/app@AWSPREVIOUS'),
      ctx,
    )
    expect(fake.calls[0]).toEqual({
      name: 'GetSecretValueCommand',
      input: { SecretId: 'acme/app', VersionStage: 'AWSPREVIOUS' },
    })
    expect(result.get('aws-sm://acme/app@AWSPREVIOUS')).toEqual({
      ok: true,
      value: 'old',
      version: 'v-0',
    })
  })

  it('maps SDK errors by name, never by their text', async () => {
    const fake = fakeClient(() => named('AccessDeniedException'))
    const result = await awsSecretsManager({ secretsManager: fake.make }).resolve(
      refs('aws-sm://acme/app'),
      ctx,
    )
    expect(result.get('aws-sm://acme/app')).toEqual({
      ok: false,
      error: { code: 'access_denied', message: 'AccessDeniedException: secret "acme/app"' },
    })
    expect(awsError(named('CredentialsProviderError'), 'x').code).toBe('unauthenticated')
    expect(awsError(named('ThrottlingException'), 'x').message).not.toContain('the text of AWS')
  })

  it('describes with DescribeSecret: the version at the stage, and no value', async () => {
    const fake = fakeClient(() => ({
      VersionIdsToStages: { 'v-2': ['AWSCURRENT'], 'v-1': ['AWSPREVIOUS'] },
    }))
    const result = await awsSecretsManager({ secretsManager: fake.make }).describe(
      refs('aws-sm://acme/app#a', 'aws-sm://acme/app#b', 'aws-sm://acme/app@AWSPREVIOUS'),
      ctx,
    )
    expect(fake.calls.map(c => c.name)).toEqual(['DescribeSecretCommand'])
    expect(result.get('aws-sm://acme/app#a')).toEqual({ ok: true, version: 'v-2' })
    expect(result.get('aws-sm://acme/app@AWSPREVIOUS')).toEqual({ ok: true, version: 'v-1' })
  })

  it('has no method that writes', () => {
    expect(Object.keys(awsSecretsManager()).sort()).toEqual([
      'describe',
      'doctor',
      'name',
      'resolve',
      'scheme',
    ])
    expect(Object.keys(awsSsm()).sort()).toEqual([
      'describe',
      'doctor',
      'name',
      'resolve',
      'scheme',
    ])
  })
})

describe('AWS SSM', () => {
  it('reads parameters with GetParameters and decryption, 10 for each call', async () => {
    const names = Array.from({ length: 12 }, (_, i) => `/acme/p${i}`)
    const fake = fakeClient((_, input) => ({
      Parameters: (input.Names as string[])
        .filter(n => n !== '/acme/p3')
        .map(n => ({ Name: n, Value: `value of ${n}`, Version: 3 })),
    }))
    const result = await awsSsm({ ssm: fake.make }).resolve(
      refs(...names.map(n => `aws-ssm://${n}`)),
      ctx,
    )
    expect(fake.calls).toHaveLength(2)
    expect(fake.calls[0]!.input.WithDecryption).toBe(true)
    expect(result.get('aws-ssm:///acme/p0')).toEqual({
      ok: true,
      value: 'value of /acme/p0',
      version: '3',
    })
    expect(result.get('aws-ssm:///acme/p3')).toMatchObject({
      ok: false,
      error: { code: 'not_found' },
    })
  })

  it('describes with DescribeParameters', async () => {
    const fake = fakeClient(() => ({ Parameters: [{ Name: '/acme/dsn', Version: 7 }] }))
    const result = await awsSsm({ ssm: fake.make }).describe(
      refs('aws-ssm:///acme/dsn', 'aws-ssm:///acme/none'),
      ctx,
    )
    expect(fake.calls[0]!.name).toBe('DescribeParametersCommand')
    expect(result.get('aws-ssm:///acme/dsn')).toEqual({ ok: true, version: '7' })
    expect(result.get('aws-ssm:///acme/none')).toMatchObject({ ok: false })
  })

  it('reports AccessDenied with the action', async () => {
    const fake = fakeClient(() => named('AccessDeniedException'))
    const result = await awsSsm({ ssm: fake.make }).resolve(
      refs('aws-ssm:///acme/production/sentry_dsn'),
      ctx,
    )
    expect(result.get('aws-ssm:///acme/production/sentry_dsn')).toEqual({
      ok: false,
      error: {
        code: 'access_denied',
        message: 'AccessDeniedException: ssm:GetParameters on /acme/production/sentry_dsn',
      },
    })
  })
})
