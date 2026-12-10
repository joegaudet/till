# @till-ts/ember

Till for Ember: a v2 addon with the `till` service. It gives the public keys, typed and tracked, takes live updates, and has test helpers.

Part of [Till](https://ember-workbench.dev/till/), one manifest for the secrets and the settings of an
app. Part of Ember Workbench.

## Install

```bash
pnpm add @till-ts/ember
```

## Use

```ts
// app/services/till.ts
import config from 'virtual:till/public'
import { tillService } from '@till-ts/ember'
import { manifest } from '../till.gen'

export default class TillService extends tillService(manifest, config) {}
```

The guide: <https://ember-workbench.dev/till/guide/ember.html>

## License

MIT
