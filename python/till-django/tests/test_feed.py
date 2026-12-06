"""The tables of the hosted store feed (ADR-0003): the migration, the SQL and the command."""

import importlib
import re
from io import StringIO
from types import SimpleNamespace
from typing import cast

import pytest
from django.core.management import call_command
from django.db import connection, migrations
from django.db.backends.base.schema import BaseDatabaseSchemaEditor
from django.db.migrations.recorder import MigrationRecorder
from django.db.migrations.state import ProjectState

from till_django.feed import FEED_SQL, REVERSE_SQL, RunSQLOnPostgreSQL, feed_sql

MIGRATION: type[migrations.Migration] = importlib.import_module(
    "till_django.migrations.0001_feed"
).Migration


def feed_operation() -> RunSQLOnPostgreSQL:
    [operation] = MIGRATION.operations
    assert isinstance(operation, RunSQLOnPostgreSQL)
    return operation


def flat(sql: str) -> str:
    """The SQL on one line, with one space between words."""
    return re.sub(r"\s+", " ", sql).strip()


class RecordingSchemaEditor:
    """A schema editor that keeps each statement, on a connection of a given vendor."""

    def __init__(self, vendor: str) -> None:
        self.connection = SimpleNamespace(vendor=vendor, alias="default")
        self.statements: list[str] = []

    def execute(self, sql: str, params: object = None) -> None:
        self.statements.append(sql)

    def forwards(self) -> None:
        state = ProjectState()
        feed_operation().database_forwards("till", self.editor(), state, state)

    def backwards(self) -> None:
        state = ProjectState()
        feed_operation().database_backwards("till", self.editor(), state, state)

    def editor(self) -> BaseDatabaseSchemaEditor:
        return cast(BaseDatabaseSchemaEditor, self)


def test_the_migration_has_one_operation_with_the_feed_sql() -> None:
    assert MIGRATION.initial
    operation = feed_operation()
    assert operation.sql == list(FEED_SQL)
    assert operation.reverse_sql == list(REVERSE_SQL)
    assert operation.describe() == "Make the Till live update tables (PostgreSQL only)"


@pytest.mark.django_db
def test_on_sqlite_the_migration_ran_and_made_no_table() -> None:
    assert connection.vendor == "sqlite"
    applied = MigrationRecorder(connection).applied_migrations()
    assert ("till", "0001_feed") in applied
    tables = connection.introspection.table_names()
    assert "till_public_config" not in tables
    assert "till_notice" not in tables


@pytest.mark.django_db(transaction=True)
def test_on_sqlite_the_migration_goes_back_and_forward_with_no_change() -> None:
    before = connection.introspection.table_names()
    call_command("migrate", "till", "zero", verbosity=0)
    assert connection.introspection.table_names() == before
    call_command("migrate", "till", verbosity=0)
    assert connection.introspection.table_names() == before


@pytest.mark.parametrize("vendor", ["sqlite", "mysql", "oracle"])
def test_the_operation_does_nothing_on_other_databases(vendor: str) -> None:
    editor = RecordingSchemaEditor(vendor)
    editor.forwards()
    editor.backwards()
    assert editor.statements == []


def test_on_postgresql_the_operation_runs_each_statement() -> None:
    editor = RecordingSchemaEditor("postgresql")
    editor.forwards()
    assert editor.statements == list(FEED_SQL)
    editor.statements.clear()
    editor.backwards()
    assert editor.statements == list(REVERSE_SQL)


def test_the_public_config_table() -> None:
    sql = flat(feed_sql())
    assert (
        "create table if not exists public.till_public_config ( "
        "environment text primary key, "
        "\"values\" jsonb not null default '{}'::jsonb, "
        "version text not null, "
        "updated_at timestamptz not null default now() );"
    ) in sql


def test_the_notice_table() -> None:
    sql = flat(feed_sql())
    assert (
        "create table if not exists public.till_notice ( "
        "id uuid primary key, "
        "environment text not null, "
        "key text not null, "
        "kind text not null check (kind in ('secret', 'server', 'public')), "
        "version text not null, "
        "changed_at timestamptz not null default now() );"
    ) in sql


def test_row_level_security_is_on_for_both_tables() -> None:
    sql = flat(feed_sql())
    assert "alter table public.till_public_config enable row level security;" in sql
    assert "alter table public.till_notice enable row level security;" in sql


def test_any_client_can_read_the_public_config_and_nobody_can_write_it() -> None:
    sql = flat(feed_sql())
    assert (
        "create policy till_public_config_read on public.till_public_config "
        "for select to public using (true);"
    ) in sql
    assert "grant select on public.till_public_config to anon;" in sql
    # With row-level security on, a role with no write policy cannot write a row.
    for command in ["insert", "update", "delete", "all"]:
        assert f"for {command}" not in sql
    assert "revoke all on public.till_public_config from anon;" in sql
    assert "revoke all on public.till_public_config from authenticated;" in sql


def test_only_the_server_role_can_read_the_notices() -> None:
    sql = flat(feed_sql())
    # The server role bypasses row-level security. The browser roles get no grant and no policy.
    assert "revoke all on public.till_notice from anon;" in sql
    assert "revoke all on public.till_notice from authenticated;" in sql
    assert "grant select on public.till_notice" not in sql
    assert "drop policy if exists till_notice_read on public.till_notice;" in sql
    assert "create policy till_notice_read" not in sql
    assert sql.count("create policy") == 1


def test_the_supabase_roles_are_used_only_if_they_exist() -> None:
    # A plain PostgreSQL database has no anon or authenticated role.
    for statement in FEED_SQL:
        if re.search(r"\b(anon|authenticated)\b", statement):
            assert statement.startswith("do $$")
            assert "from pg_roles where rolname" in statement


def test_both_tables_go_into_the_realtime_publication_if_it_exists() -> None:
    sql = flat(feed_sql())
    assert (
        "if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then"
    ) in sql
    assert "alter publication supabase_realtime add table public.till_public_config;" in sql
    assert "alter publication supabase_realtime add table public.till_notice;" in sql


def test_the_reverse_sql_drops_both_tables() -> None:
    assert list(REVERSE_SQL) == [
        "drop table if exists public.till_notice;",
        "drop table if exists public.till_public_config;",
    ]


def test_each_statement_ends_with_a_semicolon() -> None:
    for statement in (*FEED_SQL, *REVERSE_SQL):
        assert statement.endswith(";")


def test_till_feed_sql_prints_the_sql() -> None:
    out = StringIO()
    call_command("till_feed_sql", stdout=out)
    assert out.getvalue() == feed_sql()
    assert feed_sql() == "\n\n".join(FEED_SQL) + "\n"
