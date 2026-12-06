# @till-ts/vite

Till for Vite: the virtual module `virtual:till/public` with the public keys only, bake and inject modes, and two guards: the build fails on a read of a secret through `import.meta.env`, and on a secret value in the output.

Part of [Till](https://ember-workbench.dev/till/), one manifest for the secrets and the settings of an
app. Part of Ember Workbench.

## Install

```bash
pnpm add -D @till-ts/vite
```

## Use

```ts
// vite.config.mjs
import { till } from '@till-ts/vite'

export default defineConfig({
  plugins: [ember(), till({ mode: 'bake' })],
})
```

The guide: <https://ember-workbench.dev/till/guide/ember.html>

## License

MIT
