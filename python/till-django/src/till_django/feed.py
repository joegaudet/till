"""The tables of the hosted store feed for live updates (ADR-0003).

`till watch` (with `publish: supabase`) writes the public config and the notices to two tables.
Supabase Realtime sends each change to the Ember app (through the Dovetail store feed) and to
`till run --watch`. The tables hold public values, key names and versions only. They never hold
a `secret` or `server` value.

- `till_public_config`: one row for each environment. Any client can read it.
- `till_notice`: one row for each change of a key. Only the server role can read it: the
  service role, or another role that bypasses row-level security. The `anon` and
  `authenticated` roles cannot read it, so a browser never gets a notice. A browser gets the
  public values from `till_public_config` (through the Dovetail store feed).

Row-level security is on for both tables. `till_notice` has no policy. No role has a write
policy, so only a role that bypasses row-level security (the service role) or the owner of the
tables (the watcher) can write them. The statements that name the Supabase roles (`anon`,
`authenticated`) and the `supabase_realtime` publication run only if those exist, so the SQL
also runs on a plain PostgreSQL database. Each statement can run again with no change.

Migration 0001 runs these statements. After the first release of till-django, do not change
them: add statements and a new migration.
"""

from typing import Final

from django.db import migrations
from django.db.backends.base.schema import BaseDatabaseSchemaEditor
from django.db.migrations.state import ProjectState

FEED_SQL: Final[tuple[str, ...]] = (
    """\
create table if not exists public.till_public_config (
  environment text primary key,
  "values" jsonb not null default '{}'::jsonb,
  version text not null,
  updated_at timestamptz not null default now()
);""",
    """\
create table if not exists public.till_notice (
  id uuid primary key,
  environment text not null,
  key text not null,
  kind text not null check (kind in ('secret', 'server', 'public')),
  version text not null,
  changed_at timestamptz not null default now()
);""",
    """\
create index if not exists till_notice_environment_changed_at
  on public.till_notice (environment, changed_at);""",
    "alter table public.till_public_config enable row level security;",
    "alter table public.till_notice enable row level security;",
    "drop policy if exists till_public_config_read on public.till_public_config;",
    # Only the server role reads the notices: remove a read policy from an earlier SQL.
    "drop policy if exists till_notice_read on public.till_notice;",
    """\
create policy till_public_config_read on public.till_public_config
  for select to public using (true);""",
    """\
do $$
begin
  if exists (select 1 from pg_roles where rolname = 'anon') then
    revoke all on public.till_public_config from anon;
    revoke all on public.till_notice from anon;
    grant select on public.till_public_config to anon;
  end if;
  if exists (select 1 from pg_roles where rolname = 'authenticated') then
    revoke all on public.till_public_config from authenticated;
    revoke all on public.till_notice from authenticated;
    grant select on public.till_public_config to authenticated;
  end if;
end
$$;""",
    """\
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public' and tablename = 'till_public_config'
    ) then
      alter publication supabase_realtime add table public.till_public_config;
    end if;
    if not exists (
      select 1 from pg_publication_tables
      where pubname = 'supabase_realtime'
        and schemaname = 'public' and tablename = 'till_notice'
    ) then
      alter publication supabase_realtime add table public.till_notice;
    end if;
  end if;
end
$$;""",
)
"""The statements that make the tables, in order."""

REVERSE_SQL: Final[tuple[str, ...]] = (
    "drop table if exists public.till_notice;",
    "drop table if exists public.till_public_config;",
)
"""The statements that remove the tables. Their policies and publication entries go too."""


def feed_sql() -> str:
    """The SQL of `FEED_SQL` as one script, for the Supabase SQL editor or `psql`."""
    return "\n\n".join(FEED_SQL) + "\n"


class RunSQLOnPostgreSQL(migrations.RunSQL):
    """`RunSQL` that runs only on PostgreSQL. On another database it does nothing."""

    def database_forwards(
        self,
        app_label: str,
        schema_editor: BaseDatabaseSchemaEditor,
        from_state: ProjectState,
        to_state: ProjectState,
    ) -> None:
        if schema_editor.connection.vendor == "postgresql":
            super().database_forwards(app_label, schema_editor, from_state, to_state)

    def database_backwards(
        self,
        app_label: str,
        schema_editor: BaseDatabaseSchemaEditor,
        from_state: ProjectState,
        to_state: ProjectState,
    ) -> None:
        if schema_editor.connection.vendor == "postgresql":
            super().database_backwards(app_label, schema_editor, from_state, to_state)

    def describe(self) -> str:
        return "Make the Till live update tables (PostgreSQL only)"
