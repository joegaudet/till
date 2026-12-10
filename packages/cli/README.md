# @till-ts/cli

The `till` command: `init`, `run`, `check`, `status`, `get`, `gen`, `scan`, `sync`, `doctor` and `watch`. It reads the values from the stores, and prints no value.

Part of [Till](https://ember-workbench.dev/till/), one manifest for the secrets and the settings of an
app. Part of Ember Workbench.

## Install

```bash
pnpm add -D @till-ts/cli
```

## Use

```bash
till init --from .env          # a till.yml with references, not values
till run -- bin/dev             # start the app with the values in its env
till check -e production        # resolve and type-check each key
till gen                        # typed modules for TypeScript, Ruby and Python
till sync vercel-web -e production --plan
```

The guide: <https://ember-workbench.dev/till/guide/cli.html>

## License

MIT
