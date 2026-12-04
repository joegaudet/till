# Contributing

Till is one repo with three languages. The TypeScript packages use a pnpm workspace and Node
22.12 or later. The gems use Bundler and Ruby 3.3 or later. The Python packages use uv and Python
3.11 or later.

## The gate

Run all of these before you push. CI runs the same checks.

```bash
pnpm install
pnpm format:check
pnpm build
pnpm lint
pnpm typecheck
pnpm test            # Vitest for the packages; node:test for the spec, the site and the publish plan
pnpm ruby:check      # RuboCop, Steep and RSpec for ruby/till and ruby/till-rails
pnpm python:check    # Ruff, mypy (strict) and pytest for python/till-core and python/till-django
node scripts/build-site.mjs --check
```

Packages import the **built** output of other packages. Run `pnpm build` after a change to
`@till-ts/core`, before you test a package that uses it.

## The spec and the vectors

`spec/SPEC.md` is the source of truth. `spec/VERSION` holds its version, and each core has a
`SPEC_VERSION` constant that a test checks against that file. The TypeScript, Ruby and Python code
must pass the same vectors in `spec/vectors/`:

| File              | Contents                                                                           |
| ----------------- | ---------------------------------------------------------------------------------- |
| `references.json` | The reference forms of each store.                                                 |
| `coercion.json`   | The coercion of each type, and the error of each bad value.                        |
| `manifests.json`  | Valid and invalid manifests, with the error codes.                                 |
| `inject.json`     | The JSON and the tag of the browser config.                                        |
| `codegen/`        | A manifest, the env contract, and the files that `till gen` writes, byte for byte. |

When you change the spec, change the version, the vectors and all three cores in the same PR.
`spec/till.schema.json` is the JSON Schema of `till.yml`; `scripts/spec.test.mjs` checks it
against the vectors.

## Security rules

Read `spec/THREAT-MODEL.md` first. In each change:

- No output, error or log line holds a `secret` value. A test of each new command or error
  checks this.
- A store provider has no method that writes.
- Only `public` keys go to the browser config, to `TillPublic`, and over Dovetail.

## The site

The site is `docs/site`. The sources are in `docs/site/_src`; `node scripts/build-site.mjs` writes
the pages, and the output is committed. `pages.yml` publishes `docs/site` to GitHub Pages. The
footer comes from `scripts/workbench-footer` (a copy of the Ember Workbench kit: do not edit it).

## The binaries

`pnpm binary` builds the single-file `till` binaries with `bun build --compile` into
`packages/cli/bin-dist/`. The release workflow attaches them to the GitHub release.

## Releasing

Releases use changesets with one fixed version for the `@till-ts/*` packages.

1. Add a changeset to each PR that changes a package: `pnpm changeset`.
2. A push to `main` opens or updates the "chore: version packages" PR. Merge it to set the
   versions.
3. Push a `v*` tag on `main` that matches the versions. The release workflow publishes to npm
   with trusted publishing (OIDC, with provenance) and attaches the binaries.

Before the first release, each package must name this repository and `release.yml` as a trusted
publisher on npmjs.com. The version job runs only when the variable `RELEASE_APP_CLIENT_ID` and
the secret `RELEASE_APP_PRIVATE_KEY` of the release GitHub App are set.
