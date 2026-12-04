# The Till threat model

This file says what Till protects, from whom, and where its protection stops. SPEC.md is the
contract; this file is the reason for the parts of the contract that are about security. An
outside review of this file is a gate for 1.0.

## 1. What Till protects

| Asset            | Where it is                                                                                           | Who can read it                                                                              |
| ---------------- | ----------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------- |
| A `secret` value | In the store. In the memory and the env of a server process while it runs.                            | The identity of the process (an IAM role, a service account, a person with the desktop app). |
| A `server` value | The same as a secret. It is not sensitive, so `till get --reveal` can show it.                        | The same.                                                                                    |
| A `public` value | The store, the server, the browser, the Dovetail room `till/<env>`.                                   | Each person who opens the app.                                                               |
| The manifest     | The repository. It holds references and names, never secret values (except in a `local` environment). | Each person who can read the repository.                                                     |
| A target token   | The store (as a reference) or an env var (`env:NAME`).                                                | The process of `till sync` or `till watch`.                                                  |

## 2. The attackers

1. **A person who reads the repository** or a copy of it: a fork, a leaked archive, an AI tool.
2. **A person who opens the app in a browser**, and reads the bundle, the page and the network.
3. **A person who reads logs and crash reports**: CI output, an error tracker, a support ticket.
4. **A person who can subscribe to a Dovetail room** or to the Supabase or Neon feed.
5. **A dependency or a build plugin** that runs in the build or in the server.
6. **A person with the identity of the server process.** Till cannot stop this attacker; the
   store's access control and audit log are the protection.

## 3. The controls

| Threat                                                      | Attacker | Control                                                                                                                                                                                                                                                                           | Where                              |
| ----------------------------------------------------------- | -------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------- |
| A secret is committed in a config file.                     | 1        | The manifest holds references. A literal `secret` value outside a `local` environment is the error `E026`. `till init` writes references, not the values of `.env`.                                                                                                               | SPEC 5, 7                          |
| A secret is written to disk.                                | 1, 3     | `till run` puts the values in the env of the child process only. It writes no file. `load()` in Node can read the stores directly, so no env var holds the value.                                                                                                                 | SPEC 8, `@till-ts/node`            |
| A secret is printed.                                        | 3        | No command prints a `secret` value, except `till get --reveal` in a `local` environment. Errors name keys and references, never values. `till run --redact` (default in CI) masks secret values of 4 or more characters in the output of the child.                               | CLI tests: no output holds a value |
| A secret goes into the browser bundle.                      | 2        | Guard 1: `TillPublic` has no secret or server key. Guard 2: the Vite plugin fails the build on `import.meta.env.X` or `process.env.X` for a non-public key. Guard 3: the scan looks for each secret value of 8 or more characters in the output, as text, URL-encoded and base64. | SPEC 10, `@till-ts/vite`           |
| A secret goes into Next.js browser code.                    | 2        | `withTill` fails the build if a secret or server key has a `NEXT_PUBLIC_` name, or is in `env` of the config.                                                                                                                                                                     | `@till-ts/next`                    |
| A value closes the `<script>` element of the public config. | 2        | The JSON escapes `<`, `>`, `&`, U+2028 and U+2029.                                                                                                                                                                                                                                | SPEC 10, `inject.json`             |
| A secret goes over Dovetail or the store feed.              | 4        | The watcher sends public values and notices only. A notice holds the key name, the kind, the environment and the version. `assertSafe` stops a document with a non-public value before it is sent.                                                                                | ADR-0002, `@till-ts/dovetail`      |
| A value of the wrong type reaches old browser code.         | 2        | The browser keeps out a live value that does not have the generated type, and logs a warning.                                                                                                                                                                                     | `readPublicConfig`                 |
| A sync writes over a variable that a person set.            | —        | `till sync --prune` removes only the variables in the last `TILL_SYNC` record. Sync compares versions, never values, and prints no value.                                                                                                                                         | SPEC 11                            |
| A provider writes to a store.                               | 5        | The provider interface has no method that writes. A test for each provider checks this.                                                                                                                                                                                           | SPEC 8                             |

## 4. What Till does not protect

- **A secret that the server puts in a response.** The guards check the code and the build
  output. They do not see a value that server code sends in an API response or a page.
- **A short secret.** The scan skips values of fewer than 8 characters, and the redactor skips
  values of fewer than 4 characters, because they give false finds. Till says so in the output.
- **A secret in the memory or the env of a process.** A person or a dependency that runs in the
  process can read it. `load()` from the stores keeps the value out of `/proc/<pid>/environ`, but
  not out of the memory.
- **A compromised store identity.** Till uses the identity that the store trusts. The store's
  access control, audit log and rotation are the protection.
- **A transformed secret.** The scan finds a value as text, URL-encoded and base64. It does not
  find a value that code splits, encrypts, compresses or encodes in another way.
- **The platforms of the sync targets.** After `till sync`, the platform holds the value. Its
  access control applies.

## 5. When a secret leaks

1. Rotate the value in the store. Till reads the new value at the next start, or at once with
   live updates.
2. Run `till check` and `till sync` for each target that holds the value.
3. Remove the leaked copy, for example a `.env` file, a build or a chat message.
