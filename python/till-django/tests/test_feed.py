"""The tables of the hosted store feed (ADR-0003): the migration and the command.

The tests of the text of the SQL are in till-core (`tests/test_feed.py`).
"""

import importlib
import re
from io import StringIO
from types import SimpleNamespace
from typing import cast

import pytest
import till.feed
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


def test_the_sql_is_the_sql_of_till_core() -> None:
    # till-core holds the SQL, so each host makes the same tables. Its tests check the text.
    assert FEED_SQL is till.feed.FEED_SQL
    assert REVERSE_SQL is till.feed.REVERSE_SQL
    assert feed_sql() == till.feed.feed_sql()
    assert flat(feed_sql()).startswith("create table if not exists public.till_public_config (")


def test_till_feed_sql_prints_the_sql() -> None:
    out = StringIO()
    call_command("till_feed_sql", stdout=out)
    assert out.getvalue() == feed_sql()
    assert feed_sql() == "\n\n".join(FEED_SQL) + "\n"
