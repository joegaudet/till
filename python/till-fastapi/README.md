# till-fastapi

[Till](https://joegaudet.com/till/) for FastAPI. The package has:

- A check of the env at boot. A missing or invalid key stops the boot with `TillConfigError`.
- The `till_public_config()` global for Jinja2 templates, for the browser config.
- The live update tables of ADR-0003 for SQLAlchemy and Alembic, and the `feed-sql` command.

The package reads env vars only. It has no store code. The Till CLI reads the stores, and
`till run` puts each value in an env var of the FastAPI process.

## Install

```bash
pip install "till-fastapi[jinja2,sqlalchemy]"
```

This also installs `till-core`, which has the `till` command. The extras are optional:

| Extra        | For                                                               |
| ------------ | ----------------------------------------------------------------- |
| `jinja2`     | `till_fastapi.templates`: the browser config in Jinja2 templates. |
| `sqlalchemy` | `till_fastapi.feed`: the live update tables with SQLAlchemy.      |

## Set up FastAPI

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

3. Add the check to the app:

   ```python
   # acme/main.py
   from fastapi import FastAPI
   from till_fastapi import setup_till

   app = FastAPI()
   setup_till(app)
   ```

4. Read the values:

   ```python
   from till_gen import env

   stripe.api_key = env.stripe_secret_key
   ```

5. Start the server with `till run`:

   ```text
   # Procfile
   web: till run -e production -- uvicorn acme.main:app
   ```

## The check at boot

`setup_till(app)` adds the check to the lifespan of the app. The check runs at the start,
before the lifespan of the app. It reads each key of `env` in the module `till_gen`. If all the
keys are good, it logs one line at the `INFO` level, on the `till_fastapi` logger:

```text
Till: 7 keys present, types valid (production)
```

Uvicorn shows only its own loggers. To see this line, configure logging, for example with
`logging.basicConfig(level=logging.INFO)`.

If a key is missing or not valid, the lifespan raises `TillConfigError`, and uvicorn does not
start. It exits with the status 3:

```text
ERROR:    Traceback (most recent call last):
  ...
till_fastapi.conf.TillConfigError: Till: 1 key is missing for production
  MAILGUN_API_KEY  secret  str
Run `till check -e production`.

ERROR:    Application startup failed. Exiting.
```

The message gives all the missing keys and all the invalid keys. It never gives a value. The
environment name comes from the env var `TILL_ENV`.

If your code reads a key that is missing when Python imports it, `till.MissingKeys` stops the
boot before the check. That error has the same report.

If your app has a lifespan of its own, `setup_till(app)` keeps it. To run the check in your own
lifespan, call `check_env()`.

### Settings

FastAPI has no settings module. Give each setting to `setup_till`, or set the env var.

| Argument | Env var           | Default      | Contents                                                     |
| -------- | ----------------- | ------------ | ------------------------------------------------------------ |
| `env`    |                   |              | The env to check. If you give it, the module is not used.    |
| `module` | `TILL_ENV_MODULE` | `"till_gen"` | The module that `till gen` writes. The check uses its `env`. |

If `till gen` writes `acme/till_gen.py`, do `setup_till(app, module="acme.till_gen")`, or give
the env:

```python
from acme.till_gen import env

setup_till(app, env=env)
```

### Skip the check

A command that needs no env can skip the check, for example a script in a Docker build that
starts the app:

```dockerfile
RUN TILL_SKIP_CHECK=1 python scripts/export_openapi.py
```

`TILL_SKIP_CHECK` accepts `1`, `true`, `yes` and `on`. It stops the check of `setup_till` and
`check_env` only. If your code reads a key, that read still needs a value. Give the value in the
build, or do the command with `till run`.

## The browser config

Add the global to the templates:

```python
from fastapi.templating import Jinja2Templates
from till_fastapi.templates import setup_templates

templates = Jinja2Templates(directory="templates")
setup_templates(templates)
```

Then use it in the template that serves the Ember app:

```jinja
<head>
  {{ till_public_config() }}
</head>
```

The global writes the public values of the env:

```html
<script type="application/json" id="till-public">{"CHECKOUT_MODE":"hosted"}</script>
```

Only `public` keys go into the tag. The JSON escapes `<`, `>` and `&`, so the global gives
`Markup`, and Jinja2 does not escape it again. The text is the same, byte for byte, as the text
of the `{% till_public_config %}` tag of till-django.

- To use a different env, give it to the global: `{{ till_public_config(other_env) }}`.
- `setup_templates` also takes `env` and `module`, as `setup_till` does. It also takes a
  `jinja2.Environment`.
- With no template, use the function `till_fastapi.templates.till_public_config()`.

The package has no JSON route for the config. The Ember app reads the tag, and it gets the
live updates from the Dovetail store feed.

## Live updates (ADR-0003)

A FastAPI app gets live updates through Supabase Realtime, as a Django app does. `till watch`
writes the public config and the notices to two tables:

- `till_public_config`: one row for each environment, with `environment` (the primary key),
  `values` (jsonb), `version` and `updated_at`. All clients can read it.
- `till_notice`: one row for each change of a key, with `id` (uuid), `environment`, `key`,
  `kind`, `version` and `changed_at`. Only the server role (the service role) can read it. The
  `anon` and `authenticated` roles cannot read it, so a browser never gets a notice. A browser
  gets the public values from `till_public_config`.

The tables never hold a `secret` or `server` value. Row-level security is on for both tables.
No role has a write policy, so only the service role and the owner of the tables can write.

The SQL comes from `till.feed` in till-core. The migration of till-django runs the same
statements, so the tables are the same in a Django app and in a FastAPI app. The package has no
SQLAlchemy model of the tables. The functions run only on PostgreSQL. On a different database,
they do nothing.

### With Alembic

Make a revision with `alembic revision -m "till feed"`. Then call the functions in it:

```python
from alembic import op
from till_fastapi import feed


def upgrade() -> None:
    feed.upgrade(op)


def downgrade() -> None:
    feed.downgrade(op)
```

`alembic upgrade head --sql` also writes the SQL.

The tables are not in the metadata of your app, so autogenerate would remove them. Give
`feed.include_name` to `context.configure()` in `env.py`:

```python
from till_fastapi import feed

context.configure(
    connection=connection,
    target_metadata=target_metadata,
    include_name=feed.include_name,
)
```

If `env.py` has an `include_name` function of its own, call `feed.include_name` in it too.

### With no migration tool

```python
from till_fastapi.feed import create_feed_tables

create_feed_tables(engine)  # True on PostgreSQL, False on a different database
```

With an `Engine`, the statements run in a transaction of their own. With a `Connection`, they
run in the transaction of the connection: commit it. With an `AsyncEngine`, do
`await connection.run_sync(create_feed_tables)` in `async with engine.begin() as connection:`.
`drop_feed_tables` removes the tables.

### Print the SQL

If your database is not the Supabase database, print the SQL. Then run it in the SQL editor of
the Supabase project:

```bash
python -m till_fastapi feed-sql
```

The command does not check the env, so it needs no `TILL_SKIP_CHECK`.

You can run the SQL again with no change. It uses the `anon` and `authenticated` roles and the
publication only if they exist.

## Checks

```bash
uv run ruff check
uv run ruff format --check
uv run mypy
uv run pytest
```

`pnpm python:check` at the root runs these checks for each Python package.

A test compares the tag and the tables with the output of till-django, so the development
dependencies include Django and till-django. The tests that need PostgreSQL run only when the
env var `TILL_TEST_DATABASE_URL` is set, for example
`postgresql://postgres:postgres@localhost:5432/postgres`. The role must be able to make
databases and roles. The tests make and drop their own databases. They also make the roles
`anon` and `authenticated`, as on Supabase, and these roles stay. CI sets the env var.
