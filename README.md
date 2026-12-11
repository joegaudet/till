# Till

One manifest, `till.yml`, for each secret and setting of an app. 1Password, AWS, Vault, GCP and
Azure hold the values; Till reads them when a process starts, and Ember, Rails, Django, Node and
edge runtimes get typed access to them. The Ember app gets only the keys that are safe for the
browser, and the build fails when a secret gets into the bundle. Part of Ember Workbench.

Site and guide: <https://ember-workbench.dev/till/>

```yaml
# till.yml: references to the stores, never secret values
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

```bash
till run -- bin/dev            # start the app with the values in its env; no file is written
till check -e production       # resolve and type-check each key; prints no value
till gen                       # typed modules for TypeScript, Ruby and Python
```

## What is in the repo

| Path                                                 | Contents                                                                                      |
| ---------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| `spec/`                                              | The spec (`SPEC.md`), the JSON Schema of `till.yml`, the threat model and the shared vectors. |
| `packages/core`                                      | `@till-ts/core`: the manifest, the references, typed coercion, `till gen`.                    |
| `packages/cli`                                       | `@till-ts/cli`: the `till` command, and the single-file binaries.                             |
| `packages/1password`, `aws`, `vault`, `gcp`, `azure` | The store providers. They read; they never write.                                             |
| `packages/dovetail`                                  | `@till-ts/dovetail`: live updates (`till watch`), public values and notices only.             |
| `packages/node`, `next`, `edge`                      | The hosts for Node, Next.js and edge runtimes.                                                |
| `packages/vite`, `ember`                             | The Ember side: `virtual:till/public`, the `till` service and the three guards.               |
| `ruby/till`, `ruby/till-rails`                       | The gems: `Till.define`, `Till.env`, the Railtie and the boot check.                          |
| `python/till-core`, `python/till-django`             | The packages: `TillEnv`, the Django app, the template tag and the store feed.                 |
| `docs/`                                              | The one-pager, the ADRs and the site (`docs/site`).                                           |

Till is released. The `@till-ts` packages are on npm at version 0.2.0.
The gems `till` and `till-rails` are on RubyGems at version 0.1.0.
The Python packages `till-core` and `till-django` are on PyPI at version 0.1.0.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md). The gates are in its "The gate" section.

## License

MIT
