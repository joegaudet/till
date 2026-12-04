// @till-ts/next/client: the typed public keys in browser code.
//
//   import { tillPublic } from '@till-ts/next/client'
//   const config = tillPublic(manifest)   // only the public keys, typed
import type { TillPublicOf, TypedManifest } from '@till-ts/core'
import { readPublicConfig } from '@till-ts/core'

declare const process: { env: Record<string, string | undefined> }

/** The public keys that `withTill` gave to the build. Next.js inlines the env var at build time. */
export function tillPublic<M extends TypedManifest>(
  manifest: M,
  json: string | undefined = process.env.NEXT_PUBLIC_TILL_PUBLIC,
): TillPublicOf<M> {
  const read = readPublicConfig(manifest, json ? JSON.parse(json) : {})
  if (read.rejected.length > 0)
    console.warn(
      `Till: ${read.rejected.join(', ')} not used: the value does not have the type of the manifest`,
    )
  return Object.freeze(read.values) as TillPublicOf<M>
}
