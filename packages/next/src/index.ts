// @till-ts/next: the public keys of till.yml for Next.js.
//
//   // next.config.ts, with `till run -- next build`
//   import { withTill } from '@till-ts/next'
//   import { manifest } from './src/till.gen'
//   export default withTill({ reactStrictMode: true }, { manifest })
//
// Next.js puts each NEXT_PUBLIC_* value in the browser bundle, so only public keys get these
// names. Server code reads the other keys with `load()` from @till-ts/node.
import type { EnvSource, TypedManifest } from '@till-ts/core'
import { TillMissingKeysError, namesOfKind, publicConfig, readEnv } from '@till-ts/core'

export const PREFIX = 'NEXT_PUBLIC_'
/** The env var that holds the whole public config as JSON, for `tillPublic()`. */
export const CONFIG_NAME = 'NEXT_PUBLIC_TILL_PUBLIC'

export class TillLeakError extends Error {
  override name = 'TillLeakError'
}

export interface WithTillOptions {
  /** The typed manifest that `till gen` writes. */
  manifest: TypedManifest
  /** The env vars. Default: process.env. */
  source?: EnvSource
}

interface NextConfigLike {
  env?: Record<string, string | undefined>
}

/** The NEXT_PUBLIC_* env of the public keys. Throws if a secret or server key has a public name. */
export function nextPublicEnv(
  manifest: TypedManifest,
  source: EnvSource = process.env,
): Record<string, string> {
  for (const name of [...namesOfKind(manifest, 'secret'), ...namesOfKind(manifest, 'server')]) {
    const kind = manifest.keys[name]!.kind
    if (source[`${PREFIX}${name}`] !== undefined)
      throw new TillLeakError(
        `${PREFIX}${name} is set, and ${name} is a ${kind} key. Next.js would put it in the browser bundle. Remove ${PREFIX}${name}.`,
      )
  }
  const publicNames = namesOfKind(manifest, 'public')
  const publicOnly = {
    keys: Object.fromEntries(publicNames.map(n => [n, manifest.keys[n]!])),
    names: publicNames,
  }
  const { values, missing, invalid } = readEnv(publicOnly, source)
  if (missing.length > 0 || invalid.length > 0)
    throw new TillMissingKeysError(
      missing,
      invalid,
      source.TILL_ENV,
      'Run `next build` under `till run`.',
    )
  const config = publicConfig(manifest, values)
  const env: Record<string, string> = {}
  for (const [name, value] of Object.entries(config))
    env[`${PREFIX}${name}`] = typeof value === 'string' ? value : JSON.stringify(value)
  env[CONFIG_NAME] = JSON.stringify(config)
  return env
}

/** Adds the public keys to the `env` of a Next.js config. */
export function withTill<C extends NextConfigLike>(
  config: C,
  options: WithTillOptions,
): C & { env: Record<string, string | undefined> } {
  const env = nextPublicEnv(options.manifest, options.source ?? process.env)
  for (const name of Object.keys(config.env ?? {}))
    if (options.manifest.keys[name] && options.manifest.keys[name]!.kind !== 'public')
      throw new TillLeakError(
        `next.config env has ${name}, a ${options.manifest.keys[name]!.kind} key. Next.js would put it in the browser bundle.`,
      )
  return { ...config, env: { ...config.env, ...env } }
}
