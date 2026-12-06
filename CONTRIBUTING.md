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
`packages/cli/bin-dist/`. After `release.yml` makes the GitHub release of a `v*` tag,
`binaries.yml` builds the binaries again and attaches them and `SHA256SUMS` to that release. To
attach them again, run `binaries.yml` by hand with the tag.

## Releasing

Releases use changesets with one fixed version for the `@till-ts/*` packages. The release
workflow, `release.yml`, comes from the Ember Workbench release kit. `scripts/release-kit/` is a
copy of the kit, and `release-kit.json` holds the settings of this repo. Do not edit
`release.yml` or the copy: change `release-kit.json` (or the kit), then run
`node scripts/release-kit/release-kit.mjs`. `pnpm test` fails when they are not current. Only
`release.yml` publishes to a registry.

1. Add a changeset to each PR that changes a package: `pnpm changeset`.
2. A push to `main` opens or updates the "chore: version packages" PR. Merge it to set the
   versions.
3. Push a `v*` tag on `main` that matches the versions. `release.yml` publishes each version
   that a registry does not have, with trusted publishing (OIDC, with provenance or an
   attestation): the npm packages, the gems `till` and `till-rails`, and the Python packages
   `till-core` and `till-django`. Then it makes the GitHub release, and starts `pages.yml`.
   `binaries.yml` then attaches the binaries.

The versions of the gems and the Python packages are not tied to the tag. Change them in
`ruby/till/lib/till/version.rb` and in each `pyproject.toml`. A release publishes only a version
that RubyGems.org or PyPI does not have.

Before the first release:

- npm: claim each new `@till-ts/*` name with `node scripts/release-kit/claim.mjs @till-ts/<name>`,
  then set trust with `node scripts/release-kit/trust.mjs`. Both need your npm login and 2FA.
  See `scripts/release-kit/README.md`.
- PyPI and RubyGems.org: add a pending trusted publisher for each name: the repository
  `joegaudet/till`, the workflow `release.yml` and the environment `release`. `trust.mjs` prints
  the values.
- The version job runs only when the variable `RELEASE_APP_CLIENT_ID` and the secret
  `RELEASE_APP_PRIVATE_KEY` of the release GitHub App are set.
