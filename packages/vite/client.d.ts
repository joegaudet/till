// The types of the virtual module. Add "@till-ts/vite/client" to compilerOptions.types, or give
// the module the type of the generated manifest:
//
//   import type { TillPublicOf } from '@till-ts/core'
//   import type { manifest } from './till.gen'
//   declare module 'virtual:till/public' {
//     const config: TillPublicOf<typeof manifest>   // typed after readPublicConfig()
//   }
declare module 'virtual:till/public' {
  /** The public config: the public keys only, as JSON values. */
  const config: Readonly<Record<string, unknown>>
  export default config
}
