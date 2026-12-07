# @till-ts/edge

Till for edge runtimes: typed access to the bindings of Cloudflare Workers, Vercel Edge and Deno Deploy, checked one time for each isolate, and the public config through HTMLRewriter.

Part of [Till](https://ember-workbench.dev/till/), one manifest for the secrets and the settings of an
app. Part of Ember Workbench.

## Install

```bash
pnpm add @till-ts/edge
```

## Use

```ts
import { tillEnv } from '@till-ts/edge'
import { manifest } from './till.gen.ts'

export default {
  async fetch(request: Request, bindings: Env) {
    const env = tillEnv(manifest, bindings)
    return checkout(request, env.STRIPE_SECRET_KEY)
  },
}
```

The guide: <https://ember-workbench.dev/till/guide/edge.html>

## License

MIT
