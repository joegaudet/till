// Resolution of an environment (SPEC section 8): read each reference from its store, in batches,
// then coerce each value. Nothing here prints or writes a value.
import type { Description, Provider, ProviderContext, Resolution, StoreError } from '../provider.js'
import { storeError } from '../provider.js'
import type { Reference, Scheme } from '../references.js'
import { STORE_NAMES } from '../references.js'
import { CoercionError, typeFor } from '../types.js'
import type { EnvironmentModel, KeyModel, ManifestModel, SourceModel } from './index.js'
import { sourceOf } from './index.js'

export type Providers = Partial<Record<Scheme, Provider>>

export type KeyStatus = 'ok' | 'missing' | 'invalid' | 'error' | 'none'

export interface KeyResult {
  key: KeyModel
  source: SourceModel
  status: KeyStatus
  /** The string from the store, the literal or the default. Never print it. */
  raw?: string
  /** The typed value. Never print it. */
  value?: unknown
  version?: string
  /** The coercion message, for `invalid`. */
  invalid?: string
  /** The store error, for `error`. */
  error?: StoreError
}

export interface StoreUse {
  scheme: Scheme
  name: string
  keys: number
  calls?: number
}

export interface ResolveResult {
  environment: string
  keys: KeyResult[]
  /** The env vars for `till run`: the string of each key with a value. Never print them. */
  envVars: Record<string, string>
  /** The typed values. Never print them. */
  values: Record<string, unknown>
  ok: boolean
  stores: StoreUse[]
}

export interface ResolveOptions {
  /** Only these keys. Default: all keys. */
  keys?: string[]
  /** Only the versions (with `describe`): no value is read. For `check --refs-only` and watch. */
  describeOnly?: boolean
}

/** The first 12 hex digits of the SHA-256 of the text. */
export async function shortHash(text: string, length = 12): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
  return [...new Uint8Array(digest)]
    .map(b => b.toString(16).padStart(2, '0'))
    .join('')
    .slice(0, length)
}

export function contextFor(
  environment: EnvironmentModel,
  env: Record<string, string | undefined>,
): ProviderContext {
  return {
    environment: environment.name,
    env,
    ...(environment.aws ? { aws: environment.aws } : {}),
    ...(environment.op ? { op: environment.op } : {}),
    ...(environment.vault ? { vault: environment.vault } : {}),
  }
}

/** Resolves the keys of one environment. */
export async function resolveEnvironment(
  manifest: ManifestModel,
  environment: EnvironmentModel,
  providers: Providers,
  context: ProviderContext,
  options: ResolveOptions = {},
): Promise<ResolveResult> {
  const keys = manifest.keys.filter(k => !options.keys || options.keys.includes(k.name))
  const sources = keys.map(key => ({ key, source: sourceOf(key, environment.name) }))

  // One batch of references for each store, with no duplicates.
  const batches = new Map<Scheme, Map<string, Reference>>()
  for (const { source } of sources) {
    if (source.type !== 'reference') continue
    const { reference } = source
    const batch = batches.get(reference.scheme) ?? new Map<string, Reference>()
    batch.set(reference.raw, reference)
    batches.set(reference.scheme, batch)
  }

  const answers = new Map<string, Resolution | Description>()
  const stores: StoreUse[] = []
  await Promise.all(
    [...batches].map(async ([scheme, batch]) => {
      const references = [...batch.values()]
      const provider = providers[scheme]
      stores.push({
        scheme,
        name: STORE_NAMES[scheme],
        keys: sources.filter(
          s => s.source.type === 'reference' && s.source.reference.scheme === scheme,
        ).length,
      })
      if (!provider) {
        const error = storeError('unavailable', `no provider for ${scheme}:// references`)
        for (const r of references) answers.set(r.raw, { ok: false, error })
        return
      }
      let result: Map<string, Resolution | Description>
      try {
        result = options.describeOnly
          ? await provider.describe(references, context)
          : await provider.resolve(references, context)
      } catch (cause) {
        // A provider must not throw, but if one does, its message can hold anything: keep only
        // the class of the error.
        const name = cause instanceof Error ? cause.name : 'error'
        const error = storeError('unavailable', `${provider.name} failed (${name})`)
        for (const r of references) answers.set(r.raw, { ok: false, error })
        return
      }
      for (const r of references)
        answers.set(
          r.raw,
          result.get(r.raw) ?? {
            ok: false,
            error: storeError('unavailable', `${provider.name} gave no answer for ${r.raw}`),
          },
        )
    }),
  )
  stores.sort((a, b) => a.name.localeCompare(b.name))

  const results: KeyResult[] = []
  const envVars: Record<string, string> = {}
  const values: Record<string, unknown> = {}
  for (const { key, source } of sources) {
    const result: KeyResult = { key, source, status: 'ok' }
    if (source.type === 'none') {
      result.status = key.optional ? 'none' : 'missing'
      results.push(result)
      continue
    }
    if (source.type === 'reference') {
      const answer = answers.get(source.reference.raw)!
      if (!answer.ok) {
        result.status = 'error'
        result.error = answer.error
        results.push(result)
        continue
      }
      result.version = answer.version
      if ('value' in answer) result.raw = answer.value
    } else {
      result.raw = source.value
      result.version = `${source.type}:${await shortHash(source.value)}`
    }
    if (result.raw !== undefined) {
      try {
        result.value = typeFor(key.type, key.values).coerce(result.raw)
        envVars[key.name] = result.raw
        values[key.name] = result.value
      } catch (error) {
        if (!(error instanceof CoercionError)) throw error
        result.status = 'invalid'
        result.invalid = `type ${key.type}: ${error.message}`
      }
    }
    results.push(result)
  }
  return {
    environment: environment.name,
    keys: results,
    envVars,
    values,
    ok: results.every(r => r.status === 'ok' || r.status === 'none'),
    stores,
  }
}
