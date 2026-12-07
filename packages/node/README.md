# @till-ts/node

Till for Node: `load()` gives typed access to the keys of `till.yml`, from the env (under `till run`) or from the stores. It reads a changed value in place, and fills the public config of an Ember app.

Part of [Till](https://ember-workbench.dev/till/), one manifest for the secrets and the settings of an
app. Part of Ember Workbench.

## Install

```bash
pnpm add @till-ts/node
```

## Use

```ts
import { load } from '@till-ts/node'
import { manifest } from './till.gen.ts'

const env = await load(manifest)
const stripe = new Stripe(env.STRIPE_SECRET_KEY)
env.on('change', () => {
  /* make a new client */
})
```

The guide: <https://ember-workbench.dev/till/guide/node.html>

## License

MIT
