# The Till specification

Version: see `spec/VERSION`. This file is the source of truth. The TypeScript, Ruby and Python
code must agree with it, and must pass the shared vectors in `spec/vectors/`. A change to this
file needs a change to the vectors and to each implementation in the same PR.

The words MUST, MUST NOT and MAY have their RFC 2119 meaning.

## 1. Scope

Till reads the values of an app's secrets and settings from the stores that the team uses
(1Password, AWS, Vault, GCP, Azure), and gives them to the app as typed values. Till stores no
value (ADR-0001). The manifest, `till.yml`, holds references to values, never secret values,
except in an environment that is marked `local: true`.

Only the TypeScript core parses `till.yml`. The Ruby and Python libraries read env vars and the
modules that `till gen` writes (section 9). They contain no store code.

## 2. The manifest

`till.yml` is a YAML 1.2 document. `till.schema.json` is its JSON Schema. The top level has
these fields:

| Field          | Required | Contents                                                       |
| -------------- | -------- | -------------------------------------------------------------- |
| `version`      | Yes      | The integer `1`.                                               |
| `environments` | Yes      | A map of environment name to environment settings (section 3). |
| `keys`         | Yes      | A map of key name to key settings (section 4).                 |
| `targets`      | No       | A map of target name to deploy target settings (section 11).   |
| `live`         | No       | The settings for live updates (section 12).                    |
| `gen`          | No       | The output paths for `till gen` (section 9).                   |

Any other top-level field is an error (`E002`).

## 3. Environments

An environment name matches `^[a-z][a-z0-9_-]*$` (`E010`). An environment has these fields:

| Field   | Type | Contents                                                              |
| ------- | ---- | --------------------------------------------------------------------- |
| `local` | bool | `true` for an environment on a developer's computer. Default `false`. |
| `aws`   | map  | `region` and `profile` for the AWS stores.                            |
| `op`    | map  | `account` for the 1Password CLI.                                      |
| `vault` | map  | `address` and `namespace` for Vault and OpenBao.                      |

Any other field is an error (`E011`).

### 3.1 Choose the environment

A command or a library chooses the environment in this order:

1. the `-e` / `--env` option, or the `env` argument of a function;
2. the env var `TILL_ENV`;
3. the first environment, in manifest order, with `local: true`.

If none of these gives an environment, the result is the error `no environment`. An unknown
name is the error `unknown environment`.

## 4. Keys

A key name matches `^[A-Z][A-Z0-9_]*$` (`E020`). The key name is also the name of its env var.
A key has these fields:

| Field         | Required | Contents                                                                                                               |
| ------------- | -------- | ---------------------------------------------------------------------------------------------------------------------- |
| `kind`        | Yes      | `secret`, `server` or `public` (section 5). (`E021`)                                                                   |
| `type`        | No       | `string` (the default), `int`, `number`, `bool`, `url`, `json` or `enum` (section 6). (`E022`)                         |
| `values`      | For enum | A non-empty list of unique strings. Only for `enum` (`E023`, `E024`).                                                  |
| `default`     | No       | A literal for each environment that has no value. Not for `secret` keys (`E031`). It MUST coerce to the type (`E025`). |
| `optional`    | No       | `true` if the key can have no value. Default `false`.                                                                  |
| `description` | No       | Text for people and for the generated code.                                                                            |
| `<env name>`  | No       | The value in that environment: a reference or a literal (section 7).                                                   |

A field that is not in this table and is not an environment name is an error (`E027`).

For each environment, the source of a key is, in this order: its value in that environment,
then its `default`. If a key has neither, and it is not `optional`, that is an error (`E029`).

## 5. Kinds

| Kind     | Where the value can go                                                                                                              |
| -------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| `secret` | Server processes only. Till never prints it, except `till get --reveal` in a local environment. `till run --redact` masks it.       |
| `server` | Server processes only. It is not a secret (for example `WEB_CONCURRENCY`), so Till can print it with `--reveal` in any environment. |
| `public` | Server processes and the browser. Only `public` keys go into the browser config, the `TillPublic` type and live updates.            |

A literal value of a `secret` key is permitted only in an environment with `local: true`
(`E026`).

## 6. Types and coercion

A value is a string when it comes from a store, an env var or a literal. Coercion turns the
string into the typed value. `spec/vectors/coercion.json` holds the cases.

For each type except `string` and `json`, coercion first removes white space at the start and
at the end.

| Type     | Accepts                                                                                              | Typed value                                                      |
| -------- | ---------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| `string` | Any string, also the empty string. No change.                                                        | The string.                                                      |
| `int`    | `^[+-]?[0-9]+$`, in the safe integer range (±9007199254740991).                                      | An integer.                                                      |
| `number` | `^[+-]?([0-9]+\.?[0-9]*                                                                              | \.[0-9]+)([eE][+-]?[0-9]+)?$`, finite.                           | A float. |
| `bool`   | `true`, `false`, `1`, `0`, `yes`, `no`, `on`, `off`, in any letter case.                             | A boolean.                                                       |
| `url`    | An absolute URL: a scheme (`^[a-zA-Z][a-zA-Z0-9+.-]*:`), then a non-empty rest, with no white space. | The string.                                                      |
| `json`   | Valid JSON (RFC 8259).                                                                               | The parsed value.                                                |
| `enum`   | One of `values`, with the same letter case.                                                          | The string. TS code from `till gen` gives a Real Enums instance. |

A coercion error message MUST NOT contain the value. The messages are fixed:

| Type     | Message                                                            |
| -------- | ------------------------------------------------------------------ |
| `int`    | `the value is not an integer`                                      |
| `number` | `the value is not a number`                                        |
| `bool`   | `the value is not a boolean (true, false, 1, 0, yes, no, on, off)` |
| `url`    | `the value is not an absolute URL`                                 |
| `json`   | `the value is not valid JSON`                                      |
| `enum`   | `the value is not one of: <values, joined with ", ">`              |

## 7. Values: references and literals

A value in the manifest is a YAML scalar. A number or a boolean is a literal, written as its
YAML text (`8` is the literal `"8"`). A string is a reference if it starts with one of the
schemes below. Otherwise it is a literal. A string that starts with `literal:` is a literal
without that prefix (use it for a literal that looks like a reference).

| Scheme        | Store                            | Form                                                                                     |
| ------------- | -------------------------------- | ---------------------------------------------------------------------------------------- |
| `op://`       | 1Password                        | `op://<vault>/<item>/[<section>/]<field>`                                                |
| `aws-sm://`   | AWS Secrets Manager              | `aws-sm://<secret-id>[#<json-key>][@<stage>]`                                            |
| `aws-ssm://`  | AWS SSM Parameter Store          | `aws-ssm:///<parameter-name>` (the name starts with `/`) or `aws-ssm://<parameter-name>` |
| `vault://`    | HashiCorp Vault, OpenBao (KV v2) | `vault://<mount>/<path>#<key>`                                                           |
| `gcp-sm://`   | GCP Secret Manager               | `gcp-sm://<project>/<secret>[@<version>]`                                                |
| `azure-kv://` | Azure Key Vault                  | `azure-kv://<vault-name>/<secret>[@<version>]`                                           |

Rules (`E028` for each):

- `op://`: three or four parts, each not empty. Parts can contain spaces.
- `aws-sm://`: the secret id is not empty. The `#` part and the `@` part are not empty when
  present. The `@` part comes last.
- `aws-ssm://`: the name is not empty.
- `vault://`: a mount, a path of one or more parts, and a key after `#`.
- `gcp-sm://`: a project and a secret. The version is `latest` (the default) or digits.
- `azure-kv://`: a vault name (`^[a-zA-Z0-9-]{3,24}$`) and a secret name (`^[a-zA-Z0-9-]+$`).

`spec/vectors/references.json` holds the cases. A reference identifies one string value. The
`#<json-key>` of `aws-sm://` reads one top-level field of a secret that holds a JSON object.

## 8. Resolution

To resolve an environment is to get the string value and the version of each key. Each store
has a provider. A provider has exactly two operations:

- `resolve(references)`: the value and the version of each reference.
- `describe(references)`: the version of each reference, with no value. A watcher uses it.

A provider MUST NOT write to a store. A provider batches references where the store allows it
(AWS `BatchGetSecretValue` and `GetParameters`, one `op item get` for each item, one read for
each Vault path).

A version is an opaque string. A literal has the version `literal:<first 12 hex digits of the
SHA-256 of the value>`. A default has the version `default:<the same hash>`.

A store error has a code: `not_found`, `access_denied`, `unauthenticated`, `locked`,
`unavailable` or `invalid`, and a message. The message MUST NOT contain a value.

After resolution, each value is coerced (section 6). The result of an environment is:

- `values`: the typed value of each key that has a value;
- `missing`: each key with no value that is not `optional`;
- `invalid`: each key whose value does not coerce, with the message;
- `errors`: each key whose store gave an error, with the reference and the store error.

## 9. Generated code

`till gen` writes a typed module for each language in the `gen` section:

```yaml
gen:
  ts: app/till.gen.ts
  ruby: config/till.rb
  python: acme/till_gen.py
```

`till gen --check` exits with 1 if a file is not current. Each file starts with a comment
`Do not edit. Source: till.yml`. Keys are in manifest order. The output for a manifest is
fixed: `spec/vectors/codegen/` holds a manifest and the three expected files, byte for byte.

### 9.1 TypeScript

The module imports from `@till-ts/core` and, if the manifest has an `enum` key, from
`@real-enums/core`. It exports one Real Enums class for each `enum` key, then `manifest`:

```ts
export const manifest = defineManifest({
  STRIPE_SECRET_KEY: secret(string),
  CHECKOUT_MODE: publicKey(CheckoutMode, 'hosted'),
  WEB_CONCURRENCY: server(int, 2),
})
```

The functions are `secret`, `server` and `publicKey`, with the arguments `(type, default?,
options?)`. `options` is `{ optional: true }` for an optional key. The types are `string`,
`int`, `number`, `bool`, `url`, `json` and a Real Enums class.

### 9.2 Ruby

```ruby
Till.define do
  key :stripe_secret_key, :string, kind: :secret
  key :checkout_mode, :enum, kind: :public, values: %w[hosted embedded], default: "hosted"
  key :web_concurrency, :int, kind: :server, default: 2
end
```

The env var of a key is its name in capitals. `Till.env.<name>` gives the typed value.

### 9.3 Python

```python
class Env(TillEnv):
    stripe_secret_key: Secret[str]
    checkout_mode: Public[Literal["hosted", "embedded"]] = "hosted"
    web_concurrency: Server[int] = 2

env = Env()
```

The Python types are `str`, `int`, `float`, `bool`, `Url`, `Json` and `Literal[...]`. An
optional key has the type `T | None` and the default `None`. The env var of an attribute is
its name in capitals.

### 9.4 The env contract

Each language reads the values from env vars. For each key: if the env var is set, coerce it;
if it is not set, use the default; if there is no default and the key is not optional, the key
is missing. An env var that is set to the empty string is set. `spec/vectors/codegen/env.json` holds the
cases for the codegen manifest. A library that checks at boot MUST report all missing keys and
all invalid keys at one time, with the key, the kind and the type, and never the value.

## 10. The browser config

Only `public` keys go to the browser. The config is a JSON object of the typed public values, in
manifest order, with no white space. In a page it is:

```html
<script type="application/json" id="till-public">
  { "CHECKOUT_MODE": "hosted" }
</script>
```

The JSON MUST escape `<`, `>` and `&` as `\u003c`, `\u003e` and `\u0026`, and U+2028 and
U+2029 as `\u2028` and `\u2029`. `spec/vectors/inject.json` holds the cases. A key with no
value is not in the object.

### 10.1 The bundle scan

`till scan` looks in each file of a build for each `secret` value of 8 characters or more: as
text, URL-encoded (`encodeURIComponent`), and base64 (standard and URL-safe, at each of the
three byte alignments). A find names the key and the file, never the value.

## 11. Deploy targets and sync

A target has a `type` (`vercel`, `netlify`, `heroku`, `render`, `fly`, `github` or
`cloudflare`), a `token` (a reference or an env var name in the form `env:NAME`), an
`environments` map (manifest environment to the place on the target), optional `kinds`
(default: all), and the fields of its type:

| Type         | Fields                     | The value of `environments`                                               |
| ------------ | -------------------------- | ------------------------------------------------------------------------- |
| `vercel`     | `project`, optional `team` | The Vercel environment: `production`, `preview` or `development`.         |
| `netlify`    | `site`, `account`          | The Netlify deploy context, for example `production` or `deploy-preview`. |
| `heroku`     | none                       | The Heroku app.                                                           |
| `render`     | none                       | The Render service ID.                                                    |
| `fly`        | none                       | The Fly app.                                                              |
| `github`     | `repo` (`owner/name`)      | A GitHub environment, or `repo` for the secrets of the repository.        |
| `cloudflare` | `account`                  | The Worker script.                                                        |

Any other field is an error (`E040`).

`till sync` compares versions, never values. It keeps a record of the version of each key that
it wrote, as the variable `TILL_SYNC` on the target:

```json
{ "v": 1, "env": "production", "keys": { "STRIPE_PUBLISHABLE_KEY": "<version>" } }
```

On a target that cannot read its variables back (`fly`, `cloudflare`), the record is the name of
a marker secret, `TILL_SYNC_<the first 16 hex digits of the SHA-256 of the record JSON>`. If the
marker for the wanted record is there, the target is in sync. If not, sync writes all keys.

`--plan` prints the changes and writes nothing. `--prune` removes the variables that the last
record holds and that the manifest no longer sends. Sync never removes a variable that it did
not write.

## 12. Live updates

Live updates go through Dovetail (ADR-0002). The watcher (`till watch`) gets the version of each
key with `describe` at an interval (`live.interval`, default `60s`), and at once on a store
event. For each change:

- If the key is `public`, the watcher resolves the public keys and publishes the `till-config`
  document to the room `till/<env>`:

  ```json
  {
    "data": {
      "type": "till-config",
      "id": "<env>",
      "attributes": { "values": { "CHECKOUT_MODE": "hosted" }, "version": "<hash>" }
    }
  }
  ```

  `version` is the first 16 hex digits of the SHA-256 of the versions of the public keys.

- For each changed key, the watcher publishes a notice to the room `till/<env>/servers`:

  ```json
  {
    "data": {
      "type": "till-notice",
      "id": "<uuid>",
      "attributes": {
        "key": "STRIPE_SECRET_KEY",
        "kind": "secret",
        "environment": "production",
        "version": "<version>",
        "changedAt": "<ISO 8601>"
      }
    }
  }
  ```

A message on a room MUST NOT contain a `secret` or `server` value.

## 13. Errors of the manifest

| Code   | Error                                                                         |
| ------ | ----------------------------------------------------------------------------- |
| `E000` | The file is not valid YAML.                                                   |
| `E001` | `version` is not `1`.                                                         |
| `E002` | An unknown top-level field.                                                   |
| `E003` | `environments` or `keys` is missing or is not a map.                          |
| `E010` | A bad environment name.                                                       |
| `E011` | An unknown field in an environment.                                           |
| `E012` | No environment.                                                               |
| `E020` | A bad key name.                                                               |
| `E021` | A missing or bad `kind`.                                                      |
| `E022` | A bad `type`.                                                                 |
| `E023` | An `enum` key with no `values`, or with values that are not unique strings.   |
| `E024` | `values` on a key that is not an `enum`.                                      |
| `E025` | A `default` that does not coerce to the type.                                 |
| `E026` | A literal `secret` value in an environment that is not `local`.               |
| `E027` | An unknown field in a key.                                                    |
| `E028` | A bad reference.                                                              |
| `E029` | A key with no value and no default in an environment, that is not `optional`. |
| `E031` | A `default` on a `secret` key.                                                |
| `E040` | A bad target.                                                                 |
| `E050` | A bad `live` section.                                                         |
| `E060` | A bad `gen` section.                                                          |

`spec/vectors/manifests.json` holds the cases: each manifest and the codes that it gives.
