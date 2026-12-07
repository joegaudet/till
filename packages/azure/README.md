# @till-ts/azure

The Azure Key Vault store for Till: `azure-kv://<vault-name>/<secret>[@<version>]` references. It never writes.

Part of [Till](https://ember-workbench.dev/till/), one manifest for the secrets and the settings of an
app. Part of Ember Workbench.

## Install

```bash
pnpm add @till-ts/azure
```

## Use

```ts
import { azureKeyVault } from '@till-ts/azure'

const providers = { 'azure-kv': azureKeyVault() }
```

The guide: <https://ember-workbench.dev/till/guide/stores.html>

## License

MIT
