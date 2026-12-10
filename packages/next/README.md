# @till-ts/next

Till for Next.js: the public keys of `till.yml` as `NEXT_PUBLIC_*` env vars, typed in browser code. The build fails if a secret has a `NEXT_PUBLIC_` name.

Part of [Till](https://ember-workbench.dev/till/), one manifest for the secrets and the settings of an
app. Part of Ember Workbench.

## Install

```bash
pnpm add @till-ts/next
```

## Use

```ts
// next.config.ts
import { withTill } from '@till-ts/next'
import { manifest } from './src/till.gen'

export default withTill({ reactStrictMode: true }, { manifest })
```

The guide: <https://ember-workbench.dev/till/guide/node.html#next>

## License

MIT
