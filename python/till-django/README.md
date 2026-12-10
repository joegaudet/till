# till-django

[Till](https://ember-workbench.dev/till/) for Django 4.2 and later. The app has:

- A check of the env at boot. A missing or invalid key stops the boot with
  `ImproperlyConfigured`.
- The `{% till_public_config %}` template tag, for the browser config.
- A migration for the live update tables of ADR-0003, and the `till_feed_sql` command.

The app reads env vars only. It has no store code. The Till CLI reads the stores, and `till run`
puts each value in an env var of the Django process.

## Install

```bash
pip install till-django
```

This also installs `till-core`, which has the `till` command.

## Set up Django

1. Add the Python output to the `gen` section of `till.yml`:

   ```yaml
   gen:
     python: till_gen.py
   ```

2. Write the module:

   ```bash
   till gen
   ```

   Do this step again after each change to `till.yml`. In CI, do `till gen --check`.

3. Add the app to the settings:

   ```python
   INSTALLED_APPS += ["till_django"]
   ```

4. Read the values in the settings:

   ```python
   # acme/settings.py
   from till_gen import env

   STRIPE_SECRET_KEY = env.stripe_secret_key
   ANYMAIL = {"MAILGUN_API_KEY": env.mailgun_api_key}
   ```

5. Start the server with `till run`:

   ```text
   # Procfile
   web: till run -e production -- gunicorn acme.wsgi
   ```

## The check at boot

When Django starts, the app reads each key of `env` in the module `till_gen`. If all the keys
are good, the app logs one line at the `INFO` level, on the `till_django` logger:

```text
Till: 7 keys present, types valid (production)
```

If a key is missing or not valid, the boot stops:

```text
django.core.exceptions.ImproperlyConfigured: Till: 1 key is missing for production
  MAILGUN_API_KEY  secret  str
Run `till check -e production`.
```

The message gives all the missing keys and all the invalid keys. It never gives a value. The
environment name comes from the env var `TILL_ENV`.

If `settings.py` reads a key that is missing, `till.MissingKeys` stops the boot before the app
check. That error has the same report.

### Settings

| Setting           | Default      | Contents                                                   |
| ----------------- | ------------ | ---------------------------------------------------------- |
| `TILL_ENV_MODULE` | `"till_gen"` | The module that `till gen` writes. The app uses its `env`. |

If `till gen` writes `acme/till_gen.py`, set `TILL_ENV_MODULE = "acme.till_gen"`.

### Skip the check

A command that needs no env can skip the check, for example `collectstatic` in a Docker build:

```dockerfile
RUN TILL_SKIP_CHECK=1 python manage.py collectstatic --no-input
```

`TILL_SKIP_CHECK` accepts `1`, `true`, `yes` and `on`. It stops the check of the app only. If
`settings.py` reads a key, that read still needs a value. Give the value in the build, or do
the command with `till run`.

## The browser config

```django
{% load till %}
<head>
  {% till_public_config %}
</head>
```

The tag writes the public values of the env:

```html
<script type="application/json" id="till-public">{"CHECKOUT_MODE":"hosted"}</script>
```

Only `public` keys go into the tag. The JSON escapes `<`, `>` and `&`, so the tag marks its
output safe. To use a different env, give it to the tag: `{% till_public_config other_env %}`.

## Live updates (ADR-0003)

A Django app gets live updates through Supabase Realtime. `till watch` writes the public config
and the notices to two tables:

- `till_public_config`: one row for each environment, with `environment` (the primary key),
  `values` (jsonb), `version` and `updated_at`. All clients can read it.
- `till_notice`: one row for each change of a key, with `id` (uuid), `environment`, `key`,
  `kind`, `version` and `changed_at`. Only the server role (the service role) can read it. The
  `anon` and `authenticated` roles cannot read it, so a browser never gets a notice. A browser gets the public values from `till_public_config`.

The tables never hold a `secret` or `server` value. Row-level security is on for both tables.
No role has a write policy, so only the service role and the owner of the tables can write.

The migration `till.0001_feed` makes the tables and the policies. It also adds the tables to the
`supabase_realtime` publication. The migration runs only on PostgreSQL. On a different database,
it does nothing.

```bash
python manage.py migrate till
```

If your Django database is not the Supabase database, print the SQL. Then run it in the SQL
editor of the Supabase project:

```bash
TILL_SKIP_CHECK=1 python manage.py till_feed_sql
```

You can run the SQL again with no change. It uses the `anon` and `authenticated` roles and the
publication only if they exist.

To keep the tables out of the Django database, add a database router. Its `allow_migrate` must
give `False` for the app label `till`.

## Checks

```bash
uv run ruff check
uv run ruff format --check
uv run mypy
uv run pytest
```

`pnpm python:check` at the root runs these checks for each Python package.
