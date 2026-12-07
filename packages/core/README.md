# @till-ts/core

The core of Till: the manifest parser, the references, typed coercion, the store provider contract and the code that `till gen` writes. The CLI and each host package use it.

Part of [Till](https://ember-workbench.dev/till/), one manifest for the secrets and the settings of an
app. Part of Ember Workbench.

## Install

```bash
pnpm add @till-ts/core
```

## Use

```ts
import {
  defineManifest,
  secret,
  server,
  publicKey,
  string,
  int,
  url,
  checkEnv,
} from '@till-ts/core'

export const manifest = defineManifest({
  DATABASE_URL: secret(url),
  STRIPE_PUBLISHABLE_KEY: publicKey(string),
  WEB_CONCURRENCY: server(int, 2),
})

const env = checkEnv(manifest, process.env) // typed, or TillMissingKeysError
```

The guide: <https://ember-workbench.dev/till/guide/manifest.html>

## License

MIT
