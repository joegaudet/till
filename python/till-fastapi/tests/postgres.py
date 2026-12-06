"""A PostgreSQL server for the tests, from the env var `TILL_TEST_DATABASE_URL`.

The URL names a role that can make databases and roles, for example
`postgresql://postgres:postgres@localhost:5432/postgres`. Without the env var, the tests that
need PostgreSQL do not run. CI gives the env var.

Each test makes its own database and drops it at the end. The tests also make the roles `anon`
and `authenticated` of Supabase, if they are not there. Roles are for the full server, so they
stay.
"""

import os
from collections.abc import Iterator
from contextlib import contextmanager
from typing import Any

import pytest
from sqlalchemy import Engine, create_engine
from sqlalchemy.engine import URL, make_url
from till.feed import FEED_TABLES

DATABASE_URL = os.environ.get("TILL_TEST_DATABASE_URL", "")

needs_postgresql = pytest.mark.skipif(
    not DATABASE_URL, reason="TILL_TEST_DATABASE_URL is not set: no PostgreSQL server"
)

SUPABASE_ROLES = """\
do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'anon') then
    create role anon nologin;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'authenticated') then
    create role authenticated nologin;
  end if;
end
$$;"""


def url(database: str | None = None) -> URL:
    """The URL of the server for SQLAlchemy and psycopg 3, with another database if given."""
    base = make_url(DATABASE_URL).set(drivername="postgresql+psycopg")
    return base if database is None else base.set(database=database)


@contextmanager
def database(name: str, *, supabase: bool) -> Iterator[Engine]:
    """A new, empty database. With `supabase`, it has the Supabase roles and an empty
    `supabase_realtime` publication, as a Supabase project has."""
    admin = create_engine(url(), isolation_level="AUTOCOMMIT")
    try:
        with admin.connect() as connection:
            connection.exec_driver_sql(f'drop database if exists "{name}" with (force)')
            connection.exec_driver_sql(f'create database "{name}"')
            if supabase:
                connection.exec_driver_sql(SUPABASE_ROLES)
        engine = create_engine(url(name))
        try:
            if supabase:
                with engine.begin() as connection:
                    connection.exec_driver_sql("create publication supabase_realtime")
            yield engine
        finally:
            engine.dispose()
            with admin.connect() as connection:
                connection.exec_driver_sql(f'drop database if exists "{name}" with (force)')
    finally:
        admin.dispose()


# What PostgreSQL knows about the two tables: the columns, the constraints, the indexes, the
# row-level security, the policies, the grants and the publication.
SNAPSHOT = {
    "tables": """
        select c.relname, c.relkind, c.relrowsecurity, c.relforcerowsecurity
        from pg_class c join pg_namespace n on n.oid = c.relnamespace
        where n.nspname = 'public' and c.relname = any(%(tables)s)
        order by 1""",
    "columns": """
        select table_name, ordinal_position, column_name, data_type, is_nullable, column_default
        from information_schema.columns
        where table_schema = 'public' and table_name = any(%(tables)s)
        order by 1, 2""",
    "constraints": """
        select conrelid::regclass::text, conname, contype, pg_get_constraintdef(oid)
        from pg_constraint
        where conrelid::regclass::text = any(%(qualified)s)
        order by 1, 2""",
    "indexes": """
        select tablename, indexname, indexdef from pg_indexes
        where schemaname = 'public' and tablename = any(%(tables)s)
        order by 1, 2""",
    "policies": """
        select tablename, policyname, permissive, roles::text[], cmd, qual, with_check
        from pg_policies
        where schemaname = 'public' and tablename = any(%(tables)s)
        order by 1, 2""",
    "grants": """
        select table_name, grantee, privilege_type from information_schema.role_table_grants
        where table_schema = 'public' and table_name = any(%(tables)s)
        order by 1, 2, 3""",
    "publication": """
        select pubname, tablename from pg_publication_tables
        where schemaname = 'public' and tablename = any(%(tables)s)
        order by 1, 2""",
}


def snapshot(engine: Engine) -> dict[str, list[tuple[Any, ...]]]:
    """The catalog rows of the two tables, to compare two databases."""
    tables = list(FEED_TABLES)
    parameters = {"tables": tables, "qualified": tables + [f"public.{t}" for t in tables]}
    with engine.connect() as connection:
        return {
            name: [tuple(row) for row in connection.exec_driver_sql(sql, parameters)]
            for name, sql in SNAPSHOT.items()
        }
