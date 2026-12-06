// @till-ts/core: the runtime of Till. It has no dependency and no Node API, so it runs in
// Node, in the browser and at the edge. The manifest parser is in `@till-ts/core/manifest`.
export const SPEC_VERSION = '0.1.0'

export type { Json, Kind, TypeLike, TypeName, TypeSpec, EnumClass } from './types.js'
export {
  CoercionError,
  KINDS,
  MESSAGES,
  TYPE_NAMES,
  bool,
  enumOf,
  int,
  json,
  number,
  oneOf,
  string,
  toTypeSpec,
  typeFor,
  url,
} from './types.js'

export type {
  AnyKeySpec,
  KeyOptions,
  KeySpec,
  KeySpecs,
  TillEnvOf,
  TillPublicOf,
  TypedManifest,
} from './define.js'
export { defineManifest, namesOfKind, publicKey, secret, server } from './define.js'

export type {
  AwsSmReference,
  AwsSsmReference,
  AzureKvReference,
  GcpSmReference,
  OpReference,
  ParsedValue,
  Reference,
  ReferenceParts,
  Scheme,
  VaultReference,
} from './references.js'
export {
  SCHEMES,
  STORE_NAMES,
  parseReference,
  parseValue,
  schemeOf,
  shortReference,
} from './references.js'

export type { EnvReadResult, EnvSource, InvalidKey, KeyProblem } from './env.js'
export { TillMissingKeysError, bootLine, checkEnv, formatProblems, readEnv } from './env.js'

export type { PublicRead } from './inject.js'
export {
  PUBLIC_CONFIG_ID,
  injectPublicHtml,
  publicConfig,
  publicConfigTag,
  readPublicConfig,
  safeJson,
} from './inject.js'

export type { ScanFind, ScanSecret } from './scan.js'
export { MIN_SCAN_LENGTH, base64Forms, scanTargets, scanText } from './scan.js'

export type {
  Description,
  DoctorCheck,
  Provider,
  ProviderContext,
  Resolution,
  StoreError,
  StoreErrorCode,
} from './provider.js'
export { failAll, groupBy, jsonField, mapLimit, storeError } from './provider.js'
