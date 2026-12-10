# @till-ts/vault

The HashiCorp Vault and OpenBao store for Till: `vault://<mount>/<path>#<key>` references (KV version 2). It never writes.

Part of [Till](https://ember-workbench.dev/till/), one manifest for the secrets and the settings of an
app. Part of Ember Workbench.

## Install

```bash
pnpm add @till-ts/vault
```

## Use

```ts
import { vault } from '@till-ts/vault'

const providers = { vault: vault() } // VAULT_ADDR and VAULT_TOKEN, or BAO_ADDR and BAO_TOKEN
```

The guide: <https://ember-workbench.dev/till/guide/stores.html>

## License

MIT
