# @till-ts/gcp

The GCP Secret Manager store for Till: `gcp-sm://<project>/<secret>[@<version>]` references. It never writes.

Part of [Till](https://ember-workbench.dev/till/), one manifest for the secrets and the settings of an
app. Part of Ember Workbench.

## Install

```bash
pnpm add @till-ts/gcp
```

## Use

```ts
import { gcpSecretManager } from '@till-ts/gcp'

const providers = { 'gcp-sm': gcpSecretManager() }
```

The guide: <https://ember-workbench.dev/till/guide/stores.html>

## License

MIT
