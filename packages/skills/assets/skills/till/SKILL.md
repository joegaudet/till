---
name: till
description: Add, change and read the secrets and settings of an app with Till (till.yml, the till CLI, @till-ts/* hosts and stores). Use when code reads process.env or import.meta.env, when an app needs a new secret or setting, or when a value must go to the browser.
---

# Till

Till keeps one manifest, `till.yml`, for each secret and setting of an app. The manifest holds
references to the stores (1Password, AWS, Vault, GCP, Azure), never secret values. Till reads the
values when a process starts.

Guide: https://ember-workbench.dev/till/guide/

## Rules

- Do not read `process.env` or `import.meta.env` directly for app config. Add a key to
  `till.yml` and read it through Till.
- Do not write a secret value into a file: not `.env`, not `till.yml`, not a test fixture, not
  `config/environment.js`. A literal secret is permitted only in an environment with
  `local: true`.
- Do not print a resolved value in a log, an error or a test name.
- Only `public` keys go to the browser.

## The manifest

```yaml
version: 1
environments:
  development: { local: true }
  production: { aws: { region: us-east-1 } }
keys:
  DATABASE_URL:
    kind: secret
    type: url
    development: literal:postgres://localhost:5432/acme_dev
    production: aws-sm://acme/production/app#database_url
  STRIPE_PUBLISHABLE_KEY:
    kind: public
    development: op://Acme Dev/Stripe/publishable_key
    production: op://Acme/Stripe/publishable_key
  WEB_CONCURRENCY:
    kind: server
    type: int
    default: 2
```

- `kind` is `secret`, `server` or `public`. A `secret` key has no `default`.
- `type` is `string` (the default), `int`, `number`, `bool`, `url`, `json` or `enum` (with
  `values`). Use `enum` for a closed set: `till gen` gives a Real Enums class for it.
- References: `op://`, `aws-sm://`, `aws-ssm://`, `vault://`, `gcp-sm://`, `azure-kv://`. Use
  `literal:` for a literal that looks like a reference.
- `optional: true` for a key that can have no value.

Spec: `spec/SPEC.md` in the Till repo. Guide: https://ember-workbench.dev/till/guide/manifest.html

## The CLI (`@till-ts/cli`)

```bash
till init --from .env          # a till.yml with references, not values
till run -- bin/dev            # start the app with the values in its env; no file is written
till check -e production       # resolve and type-check each key; prints no value
till gen                       # typed modules for TypeScript, Ruby and Python
till scan -e production dist/  # find secret values in build output
```

Run `till gen` after each change to `till.yml`. Run
`till check` for each environment that you changed.

## Read the values

Node (`@till-ts/node`):

```ts
import { load } from '@till-ts/node'
import { manifest } from './till.gen.ts'

const env = await load(manifest)
const stripe = new Stripe(env.STRIPE_SECRET_KEY)
```

Edge (`@till-ts/edge`): `tillEnv(manifest, bindings)`. Next.js (`@till-ts/next`):
`withTill(nextConfig, { manifest })` in `next.config.ts`. Without a host package, use
`checkEnv(manifest, process.env)` from `@till-ts/core`.

Ember (`@till-ts/vite` and `@till-ts/ember`):

```ts
// vite.config.mjs
plugins: [ember(), till({ mode: 'bake' })] // or mode: 'inject'

// app/services/till.ts
import config from 'virtual:till/public'
import { tillService } from '@till-ts/ember'
import { manifest } from '../till.gen'

export default class TillService extends tillService(manifest, config) {}
```

Read `this.till.public.STRIPE_PUBLISHABLE_KEY`. `TillPublic` has no secret or server key, so a
read of one fails the type check. The Vite plugin and `till scan` also fail the build on a
secret. Guide: https://ember-workbench.dev/till/guide/ember.html

## Tests

Set the public values with `@till-ts/ember/test-support`. The helpers take the owner, so they
work with Harnessed tests:

```ts
import { setTillPublic, setupTill } from '@till-ts/ember/test-support'

setupTill(hooks, { STRIPE_PUBLISHABLE_KEY: 'pk_test_1', CHECKOUT_MODE: 'hosted' })
// in a test:
setTillPublic(this.owner, { CHECKOUT_MODE: 'embedded' })
```

Write component tests with a Harnessed harness and `@harnessed-ts/should` matchers
(`await h.total.should.equal('$10')`), not raw `find` or `assert.dom`.

Security model: https://ember-workbench.dev/till/guide/security.html
