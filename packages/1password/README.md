# @till-ts/1password

The 1Password store for Till: `op://<vault>/<item>/[<section>/]<field>` references, read with the 1Password CLI (`op`). It never writes.

Part of [Till](https://ember-workbench.dev/till/), one manifest for the secrets and the settings of an
app. Part of Ember Workbench.

## Install

```bash
pnpm add @till-ts/1password
```

## Use

```ts
import { onePassword } from '@till-ts/1password'

const providers = { op: onePassword({ concurrency: 4 }) }
```

The guide: <https://ember-workbench.dev/till/guide/stores.html>

## License

MIT
