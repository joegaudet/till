// Parses and checks `till.yml` (SPEC sections 2 to 5, 7, 11 to 13). Only the TypeScript core
// reads the manifest. This entry point needs the `yaml` package; the main entry does not, so
// edge code can import it.
import { parseDocument } from 'yaml'

import type { KeySpec, TypedManifest } from '../define.js'
import { defineManifest } from '../define.js'
import type { Reference } from '../references.js'
import { parseValue } from '../references.js'
import type { Kind, TypeName } from '../types.js'
import { CoercionError, KINDS, TYPE_NAMES, typeFor } from '../types.js'

export interface EnvironmentModel {
  name: string
  local: boolean
  aws?: { region?: string; profile?: string }
  op?: { account?: string }
  vault?: { address?: string; namespace?: string }
}

export type ValueModel =
  { type: 'reference'; reference: Reference } | { type: 'literal'; value: string }

export interface KeyModel {
  name: string
  kind: Kind
  type: TypeName
  values?: string[]
  /** The raw default, as a literal. */
  default?: string
  optional: boolean
  description?: string
  /** The value in each environment that sets one. */
  values_by_env: Record<string, ValueModel>
}

export const TARGET_TYPES = [
  'vercel',
  'netlify',
  'heroku',
  'render',
  'fly',
  'github',
  'cloudflare',
] as const
export type TargetType = (typeof TARGET_TYPES)[number]

export interface TargetModel {
  name: string
  type: TargetType
  /** A reference, or `env:NAME`. */
  token: string
  /** Manifest environment to the target's environment, app, service or script. */
  environments: Record<string, string>
  kinds: Kind[]
  /** The other fields of the target (project, team, site, account, repo, script). */
  options: Record<string, string>
}

export const PUBLISHERS = ['dovetail-server', 'rails', 'supabase', 'neon'] as const
export type Publisher = (typeof PUBLISHERS)[number]
export const LIVE_EVENTS = ['aws-eventbridge', 'gcp-pubsub', 'azure-event-grid'] as const

export interface LiveModel {
  publish: Publisher
  url: string
  token?: string
  /** The poll interval in milliseconds. */
  interval: number
  events?: (typeof LIVE_EVENTS)[number]
  syncOnChange: string[]
}

export interface GenModel {
  ts?: string
  ruby?: string
  python?: string
}

export interface ManifestModel {
  version: 1
  environments: EnvironmentModel[]
  keys: KeyModel[]
  targets: TargetModel[]
  live?: LiveModel
  gen: GenModel
}

export interface ManifestError {
  code: string
  /** Where the error is, for example `keys.STRIPE_SECRET_KEY.production`. */
  path: string
  message: string
}

export type ParseResult =
  | { ok: true; manifest: ManifestModel; errors: [] }
  | { ok: false; manifest?: undefined; errors: ManifestError[] }

const ENV_NAME = /^[a-z][a-z0-9_-]*$/
const KEY_NAME = /^[A-Z][A-Z0-9_]*$/
const INTERVAL = /^([0-9]+)(ms|s|m|h)$/
const TOP_LEVEL = ['version', 'environments', 'keys', 'targets', 'live', 'gen']
const ENV_FIELDS: Record<string, string[]> = {
  aws: ['region', 'profile'],
  op: ['account'],
  vault: ['address', 'namespace'],
}
const KEY_FIELDS = ['kind', 'type', 'values', 'default', 'optional', 'description']
const TARGET_FIELDS: Record<TargetType, { required: string[]; optional: string[] }> = {
  vercel: { required: ['project'], optional: ['team'] },
  netlify: { required: ['site', 'account'], optional: [] },
  heroku: { required: [], optional: [] },
  render: { required: [], optional: [] },
  fly: { required: [], optional: [] },
  github: { required: ['repo'], optional: [] },
  cloudflare: { required: ['account'], optional: [] },
}

type Raw = string | null | Raw[] | { [key: string]: Raw }

const isMap = (v: Raw | undefined): v is { [key: string]: Raw } =>
  typeof v === 'object' && v !== null && !Array.isArray(v)
const isList = (v: Raw | undefined): v is Raw[] => Array.isArray(v)
const isText = (v: Raw | undefined): v is string => typeof v === 'string'

const MS: Record<string, number> = { ms: 1, s: 1000, m: 60_000, h: 3_600_000 }

/** `60s` and the like, in milliseconds, or `null`. */
export function parseInterval(text: string): number | null {
  const match = INTERVAL.exec(text)
  return match ? Number(match[1]) * MS[match[2]!]! : null
}

/**
 * Parses `till.yml`. The YAML is read with the failsafe schema, so each scalar is its text:
 * `8` is the literal "8", as SPEC section 7 says.
 */
export function parseManifest(text: string): ParseResult {
  const errors: ManifestError[] = []
  const fail = (code: string, path: string, message: string) => {
    errors.push({ code, path, message })
  }

  const doc = parseDocument(text, { schema: 'failsafe', uniqueKeys: true })
  if (doc.errors.length > 0) {
    return {
      ok: false,
      errors: doc.errors.map(e => ({ code: 'E000', path: '', message: e.message })),
    }
  }
  const root = doc.toJS() as Raw
  if (!isMap(root))
    return { ok: false, errors: [{ code: 'E003', path: '', message: 'till.yml is not a map' }] }

  for (const field of Object.keys(root))
    if (!TOP_LEVEL.includes(field)) fail('E002', field, `unknown top-level field "${field}"`)
  if (root.version !== '1') fail('E001', 'version', 'version must be 1')

  // Environments.
  const environments: EnvironmentModel[] = []
  if (!isMap(root.environments)) fail('E003', 'environments', 'environments must be a map')
  else {
    for (const [name, raw] of Object.entries(root.environments)) {
      const path = `environments.${name}`
      if (!ENV_NAME.test(name)) {
        fail(
          'E010',
          path,
          `"${name}" is not a valid environment name (lower case, digits, - and _)`,
        )
        continue
      }
      const env: EnvironmentModel = { name, local: false }
      const settings = raw === null || raw === '' ? {} : raw
      if (!isMap(settings)) {
        fail('E011', path, 'an environment must be a map')
        continue
      }
      for (const [field, value] of Object.entries(settings)) {
        if (field === 'local') {
          if (value !== 'true' && value !== 'false')
            fail('E011', `${path}.local`, 'local must be true or false')
          env.local = value === 'true'
        } else if (field in ENV_FIELDS) {
          if (
            !isMap(value) ||
            Object.keys(value).some(k => !ENV_FIELDS[field]!.includes(k)) ||
            Object.values(value).some(v => !isText(v))
          )
            fail(
              'E011',
              `${path}.${field}`,
              `${field} takes only: ${ENV_FIELDS[field]!.join(', ')}`,
            )
          else (env as unknown as Record<string, unknown>)[field] = value
        } else fail('E011', `${path}.${field}`, `unknown environment field "${field}"`)
      }
      environments.push(env)
    }
    if (Object.keys(root.environments).length === 0)
      fail('E012', 'environments', 'the manifest has no environment')
  }
  const envNames = new Set(environments.map(e => e.name))
  const allEnvNames = new Set(isMap(root.environments) ? Object.keys(root.environments) : [])
  const localEnvs = new Set(environments.filter(e => e.local).map(e => e.name))

  // Keys.
  const keys: KeyModel[] = []
  if (!isMap(root.keys)) fail('E003', 'keys', 'keys must be a map')
  else {
    for (const [name, raw] of Object.entries(root.keys)) {
      const path = `keys.${name}`
      if (!KEY_NAME.test(name))
        fail('E020', path, `"${name}" is not a valid key name (upper case, digits and _)`)
      if (!isMap(raw)) {
        fail('E021', path, 'a key must be a map with a kind')
        continue
      }
      const kind = raw.kind
      if (!isText(kind) || !(KINDS as readonly string[]).includes(kind)) {
        fail('E021', `${path}.kind`, 'kind must be secret, server or public')
      }
      const type = raw.type ?? 'string'
      let typeOk = true
      if (!isText(type) || !(TYPE_NAMES as readonly string[]).includes(type)) {
        fail('E022', `${path}.type`, `type must be one of: ${TYPE_NAMES.join(', ')}`)
        typeOk = false
      }
      let values: string[] | undefined
      if (raw.values !== undefined) {
        if (type !== 'enum') fail('E024', `${path}.values`, 'values is only for an enum key')
        else if (
          !isList(raw.values) ||
          raw.values.length === 0 ||
          !raw.values.every(isText) ||
          new Set(raw.values).size !== raw.values.length
        ) {
          fail('E023', `${path}.values`, 'an enum needs a list of unique strings')
          typeOk = false
        } else values = raw.values as string[]
      } else if (type === 'enum') {
        fail('E023', `${path}.values`, 'an enum needs values')
        typeOk = false
      }
      const key: KeyModel = {
        name,
        kind: kind as Kind,
        type: type as TypeName,
        optional: raw.optional === 'true',
        values_by_env: {},
      }
      if (values) key.values = values
      if (raw.optional !== undefined && raw.optional !== 'true' && raw.optional !== 'false')
        fail('E027', `${path}.optional`, 'optional must be true or false')
      if (isText(raw.description)) key.description = raw.description
      if (raw.default !== undefined && raw.default !== null) {
        if (kind === 'secret')
          fail(
            'E031',
            `${path}.default`,
            'a secret key cannot have a default: put the value in a store',
          )
        else if (!isText(raw.default))
          fail('E025', `${path}.default`, 'the default must be a scalar')
        else {
          key.default = raw.default
          if (typeOk) {
            try {
              typeFor(type as TypeName, values).coerce(raw.default)
            } catch (error) {
              if (!(error instanceof CoercionError)) throw error
              fail(
                'E025',
                `${path}.default`,
                `the default is not valid: type ${String(type)}: ${error.message}`,
              )
            }
          }
        }
      }
      for (const [field, value] of Object.entries(raw)) {
        if (KEY_FIELDS.includes(field)) continue
        if (!allEnvNames.has(field)) {
          fail('E027', `${path}.${field}`, `"${field}" is not a key field or an environment`)
          continue
        }
        if (!envNames.has(field)) continue
        if (value === null) continue
        if (!isText(value)) {
          fail('E028', `${path}.${field}`, 'a value must be a reference or a literal')
          continue
        }
        const parsed = parseValue(value)
        if (parsed.type === 'error') fail('E028', `${path}.${field}`, parsed.message)
        else if (parsed.type === 'reference') key.values_by_env[field] = parsed
        else {
          if (kind === 'secret' && !localEnvs.has(field))
            fail(
              'E026',
              `${path}.${field}`,
              `a secret value cannot be a literal in "${field}": "${field}" is not local. Put the value in a store and use a reference.`,
            )
          key.values_by_env[field] = parsed
        }
      }
      // A key with a bad kind, or with a default (valid or not), has its own error already.
      const hasDefault = raw.default !== undefined && raw.default !== null
      if (KINDS.includes(kind as Kind) && !hasDefault && !key.optional)
        for (const env of environments) {
          const value = raw[env.name]
          if (value === undefined || value === null)
            fail(
              'E029',
              `${path}.${env.name}`,
              `${name} has no value in ${env.name}, and no default. Add a value, a default, or optional: true.`,
            )
        }
      keys.push(key)
    }
  }

  // Targets.
  const targets: TargetModel[] = []
  if (root.targets !== undefined) {
    if (!isMap(root.targets)) fail('E040', 'targets', 'targets must be a map')
    else
      for (const [name, raw] of Object.entries(root.targets)) {
        const path = `targets.${name}`
        const before = errors.length
        if (!isMap(raw)) {
          fail('E040', path, 'a target must be a map')
          continue
        }
        const type = raw.type
        if (!isText(type) || !(TARGET_TYPES as readonly string[]).includes(type)) {
          fail('E040', `${path}.type`, `type must be one of: ${TARGET_TYPES.join(', ')}`)
          continue
        }
        const fields = TARGET_FIELDS[type as TargetType]
        const options: Record<string, string> = {}
        for (const [field, value] of Object.entries(raw)) {
          if (['type', 'token', 'environments', 'kinds'].includes(field)) continue
          if (![...fields.required, ...fields.optional].includes(field))
            fail('E040', `${path}.${field}`, `unknown ${type} target field "${field}"`)
          else if (!isText(value)) fail('E040', `${path}.${field}`, `${field} must be text`)
          else options[field] = value
        }
        for (const field of fields.required)
          if (!(field in options))
            fail('E040', `${path}.${field}`, `a ${type} target needs ${field}`)
        const token = raw.token
        if (!isText(token))
          fail('E040', `${path}.token`, 'a target needs a token: a reference or env:NAME')
        else if (!token.startsWith('env:') && parseValue(token).type !== 'reference')
          fail(
            'E040',
            `${path}.token`,
            'the token must be a reference or env:NAME, never a literal',
          )
        const environmentsMap: Record<string, string> = {}
        if (!isMap(raw.environments) || Object.keys(raw.environments).length === 0)
          fail(
            'E040',
            `${path}.environments`,
            'a target needs environments: a map of manifest environment to target environment',
          )
        else
          for (const [env, value] of Object.entries(raw.environments)) {
            if (!envNames.has(env))
              fail(
                'E040',
                `${path}.environments.${env}`,
                `"${env}" is not an environment of the manifest`,
              )
            else if (!isText(value))
              fail('E040', `${path}.environments.${env}`, 'the target environment must be text')
            else environmentsMap[env] = value
          }
        let kinds: Kind[] = [...KINDS]
        if (raw.kinds !== undefined) {
          if (
            !isList(raw.kinds) ||
            !raw.kinds.every(k => isText(k) && (KINDS as readonly string[]).includes(k))
          )
            fail('E040', `${path}.kinds`, 'kinds must be a list of secret, server and public')
          else kinds = raw.kinds as Kind[]
        }
        if (errors.length === before)
          targets.push({
            name,
            type: type as TargetType,
            token: token as string,
            environments: environmentsMap,
            kinds,
            options,
          })
      }
  }

  // Live updates.
  let live: LiveModel | undefined
  if (root.live !== undefined) {
    const raw = root.live
    if (!isMap(raw)) fail('E050', 'live', 'live must be a map')
    else {
      const before = errors.length
      const known = ['publish', 'url', 'token', 'interval', 'events', 'sync_on_change']
      for (const field of Object.keys(raw))
        if (!known.includes(field)) fail('E050', `live.${field}`, `unknown live field "${field}"`)
      if (!isText(raw.publish) || !(PUBLISHERS as readonly string[]).includes(raw.publish))
        fail('E050', 'live.publish', `publish must be one of: ${PUBLISHERS.join(', ')}`)
      if (!isText(raw.url) || !/^(wss?|https?):\/\/\S+$/.test(raw.url))
        fail('E050', 'live.url', 'url must be a ws, wss, http or https URL')
      if (
        raw.token !== undefined &&
        (!isText(raw.token) ||
          (!raw.token.startsWith('env:') && parseValue(raw.token).type !== 'reference'))
      )
        fail('E050', 'live.token', 'the token must be a reference or env:NAME')
      const interval =
        raw.interval === undefined
          ? 60_000
          : isText(raw.interval)
            ? parseInterval(raw.interval)
            : null
      if (interval === null)
        fail('E050', 'live.interval', 'interval must be a number and a unit, for example 60s')
      if (
        raw.events !== undefined &&
        (!isText(raw.events) || !(LIVE_EVENTS as readonly string[]).includes(raw.events))
      )
        fail('E050', 'live.events', `events must be one of: ${LIVE_EVENTS.join(', ')}`)
      const syncOnChange = raw.sync_on_change === undefined ? [] : raw.sync_on_change
      if (!isList(syncOnChange) || !syncOnChange.every(isText))
        fail('E050', 'live.sync_on_change', 'sync_on_change must be a list of target names')
      else
        for (const name of syncOnChange)
          if (!targets.some(t => t.name === name) && !(isMap(root.targets) && name in root.targets))
            fail('E050', 'live.sync_on_change', `"${name}" is not a target`)
      if (errors.length === before)
        live = {
          publish: raw.publish as Publisher,
          url: raw.url as string,
          ...(raw.token === undefined ? {} : { token: raw.token as string }),
          interval: interval!,
          ...(raw.events === undefined
            ? {}
            : { events: raw.events as LiveModel['events'] & string }),
          syncOnChange: syncOnChange as string[],
        } as LiveModel
    }
  }

  // Generated code.
  const gen: GenModel = {}
  if (root.gen !== undefined) {
    if (!isMap(root.gen)) fail('E060', 'gen', 'gen must be a map')
    else
      for (const [field, value] of Object.entries(root.gen)) {
        if (!['ts', 'ruby', 'python'].includes(field))
          fail('E060', `gen.${field}`, 'gen takes only: ts, ruby, python')
        else if (!isText(value) || value === '')
          fail('E060', `gen.${field}`, 'a gen path must be text')
        else gen[field as keyof GenModel] = value
      }
  }

  if (errors.length > 0) return { ok: false, errors }
  return {
    ok: true,
    errors: [],
    manifest: { version: 1, environments, keys, targets, ...(live ? { live } : {}), gen },
  }
}

/** The error codes of a manifest, sorted and unique (the form of the vectors). */
export function errorCodes(text: string): string[] {
  return [...new Set(parseManifest(text).errors.map(e => e.code))].sort()
}

export type SourceModel =
  | { type: 'reference'; reference: Reference }
  | { type: 'literal'; value: string }
  | { type: 'default'; value: string }
  | { type: 'none' }

/** Where the value of a key in an environment comes from (SPEC section 4). */
export function sourceOf(key: KeyModel, environment: string): SourceModel {
  const value = key.values_by_env[environment]
  if (value) return value
  if (key.default !== undefined) return { type: 'default', value: key.default }
  return { type: 'none' }
}

export function findEnvironment(
  manifest: ManifestModel,
  name: string,
): EnvironmentModel | undefined {
  return manifest.environments.find(e => e.name === name)
}

/**
 * The environment to use (SPEC section 3.1): the option, then `TILL_ENV`, then the first local
 * environment.
 */
export function chooseEnvironment(
  manifest: ManifestModel,
  option: string | undefined,
  envVar: string | undefined,
):
  | { ok: true; environment: EnvironmentModel; how: 'option' | 'TILL_ENV' | 'default' }
  | { ok: false; error: string } {
  const pick = option ?? envVar
  if (pick !== undefined && pick !== '') {
    const found = findEnvironment(manifest, pick)
    if (!found)
      return {
        ok: false,
        error: `unknown environment "${pick}". The environments are: ${manifest.environments.map(e => e.name).join(', ')}`,
      }
    return { ok: true, environment: found, how: option !== undefined ? 'option' : 'TILL_ENV' }
  }
  const local = manifest.environments.find(e => e.local)
  if (local) return { ok: true, environment: local, how: 'default' }
  return {
    ok: false,
    error: 'no environment: use -e <name> or set TILL_ENV. No environment is local.',
  }
}

/** The typed manifest of a parsed `till.yml`, for the runtime functions of the core. */
export function typedManifest(manifest: ManifestModel): TypedManifest {
  const specs: Record<string, KeySpec> = {}
  for (const key of manifest.keys) {
    const type = typeFor(key.type, key.values)
    specs[key.name] = {
      kind: key.kind,
      type,
      default: key.default === undefined ? undefined : type.coerce(key.default),
      hasDefault: key.default !== undefined,
      optional: key.optional,
      ...(key.description === undefined ? {} : { description: key.description }),
    }
  }
  return defineManifest(specs)
}

export type {
  KeyResult,
  KeyStatus,
  Providers,
  ResolveOptions,
  ResolveResult,
  StoreUse,
} from './resolve.js'
export { contextFor, resolveEnvironment, shortHash } from './resolve.js'
export type { Language } from './gen.js'
export { GENERATORS, generatePython, generateRuby, generateTypeScript, pascalCase } from './gen.js'
