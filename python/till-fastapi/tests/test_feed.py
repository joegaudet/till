"""The tables of the hosted store feed (ADR-0003) with SQLAlchemy and Alembic, and the command."""

import asyncio
import io
import os
import subprocess
import sys
from pathlib import Path
from types import SimpleNamespace
from typing import cast

import pytest
from alembic.autogenerate import compare_metadata
from alembic.operations import Operations
from alembic.runtime.environment import IncludeNameFn
from alembic.runtime.migration import MigrationContext
from sqlalchemy import Connection, MetaData, create_engine, inspect
from sqlalchemy.engine import URL
from sqlalchemy.ext.asyncio import create_async_engine
from till.feed import FEED_SQL, FEED_TABLES, REVERSE_SQL, feed_sql

from till_fastapi import feed
from till_fastapi._cli import main
from till_fastapi.feed import (
    AlembicOperations,
    create_feed_tables,
    downgrade,
    drop_feed_tables,
    include_name,
    upgrade,
)

from . import alembic_revision
from .postgres import database, needs_postgresql, snapshot

ROOT = Path(__file__).resolve().parent.parent


class RecordingConnection:
    """A connection that keeps each statement, on a database of a given dialect."""

    def __init__(self, dialect: str) -> None:
        self.dialect = SimpleNamespace(name=dialect)
        self.statements: list[str] = []

    def exec_driver_sql(self, statement: str) -> None:
        self.statements.append(statement)

    def connection(self) -> Connection:
        return cast(Connection, self)


class RecordingOperations:
    """The part of `alembic.op` that the functions use. It keeps each statement."""

    def __init__(self, dialect: str, *, as_sql: bool = False) -> None:
        self.context = SimpleNamespace(dialect=SimpleNamespace(name=dialect), as_sql=as_sql)
        self.statements: list[str] = []

    def get_context(self) -> SimpleNamespace:
        return self.context

    def execute(self, sqltext: str) -> None:
        self.statements.append(sqltext)

    def op(self) -> AlembicOperations:
        return cast(AlembicOperations, self)


def offline_sql(dialect: str, run: str) -> str:
    """The SQL that Alembic writes in offline mode (`alembic upgrade --sql`)."""
    output = io.StringIO()
    context = MigrationContext.configure(
        dialect_name=dialect, opts={"as_sql": True, "output_buffer": output}
    )
    (upgrade if run == "upgrade" else downgrade)(Operations(context))
    return output.getvalue()


def test_the_module_gives_the_sql_of_till_core() -> None:
    assert feed.FEED_SQL is FEED_SQL
    assert feed.REVERSE_SQL is REVERSE_SQL
    assert feed.FEED_TABLES is FEED_TABLES
    assert feed.feed_sql() == feed_sql()


@pytest.mark.parametrize("dialect", ["sqlite", "mysql", "oracle", "mssql"])
def test_the_functions_do_nothing_on_other_databases(dialect: str) -> None:
    connection = RecordingConnection(dialect)
    assert create_feed_tables(connection.connection()) is False
    assert drop_feed_tables(connection.connection()) is False
    assert connection.statements == []
    operations = RecordingOperations(dialect)
    upgrade(operations.op())
    downgrade(operations.op())
    assert operations.statements == []


def test_on_postgresql_the_functions_run_each_statement() -> None:
    connection = RecordingConnection("postgresql")
    assert create_feed_tables(connection.connection()) is True
    assert connection.statements == list(FEED_SQL)
    connection.statements.clear()
    assert drop_feed_tables(connection.connection()) is True
    assert connection.statements == list(REVERSE_SQL)


def test_on_postgresql_upgrade_and_downgrade_run_each_statement() -> None:
    operations = RecordingOperations("postgresql")
    upgrade(operations.op())
    assert operations.statements == list(FEED_SQL)
    operations.statements.clear()
    downgrade(operations.op())
    assert operations.statements == list(REVERSE_SQL)


def test_on_sqlite_the_engine_makes_no_table() -> None:
    engine = create_engine("sqlite://")
    assert create_feed_tables(engine) is False
    with engine.connect() as connection:
        upgrade(Operations(MigrationContext.configure(connection)))
    assert inspect(engine).get_table_names() == []
    assert drop_feed_tables(engine) is False


def test_alembic_offline_mode_writes_each_statement_once() -> None:
    # Alembic writes a `;` after each statement, so upgrade() gives it the statement with no `;`.
    assert offline_sql("postgresql", "upgrade") == "".join(f"{s}\n\n" for s in FEED_SQL)
    assert offline_sql("postgresql", "downgrade") == "".join(f"{s}\n\n" for s in REVERSE_SQL)
    assert offline_sql("sqlite", "upgrade") == ""


def test_a_revision_with_alembic_op_runs_the_statements() -> None:
    output = io.StringIO()
    context = MigrationContext.configure(
        dialect_name="postgresql", opts={"as_sql": True, "output_buffer": output}
    )
    with Operations.context(context):
        alembic_revision.upgrade()
        alembic_revision.downgrade()
    assert output.getvalue() == "".join(f"{s}\n\n" for s in (*FEED_SQL, *REVERSE_SQL))


def test_include_name_has_the_type_of_the_alembic_option() -> None:
    option: IncludeNameFn = include_name
    assert option is include_name


def test_include_name_keeps_the_tables_out_of_autogenerate() -> None:
    for table in FEED_TABLES:
        assert include_name(table, "table", {"schema_name": None}) is False
        assert include_name(table, "table", {"schema_name": "public"}) is False
        assert include_name(table, "table", {"schema_name": "other"}) is True
        assert include_name(table, "column", {"table_name": table}) is True
    assert include_name("notes", "table", {"schema_name": None}) is True
    assert include_name("public", "schema", {}) is True


def test_autogenerate_with_include_name_does_not_remove_the_tables() -> None:
    engine = create_engine("sqlite://")
    with engine.begin() as connection:
        for table in FEED_TABLES:
            connection.exec_driver_sql(f"create table {table} (id text primary key)")
    with engine.connect() as connection:
        plain = MigrationContext.configure(connection)
        assert sorted(diff[1].name for diff in compare_metadata(plain, MetaData())) == sorted(
            FEED_TABLES
        )
        filtered = MigrationContext.configure(connection, opts={"include_name": include_name})
        assert compare_metadata(filtered, MetaData()) == []


def test_feed_sql_prints_the_sql(capsys: pytest.CaptureFixture[str]) -> None:
    assert main(["feed-sql"]) == 0
    assert capsys.readouterr().out == feed_sql()


def test_python_m_till_fastapi_feed_sql_needs_no_env() -> None:
    # The command does not check the env: no till_gen module, and a secret key is missing.
    env = {**os.environ, "TILL_ENV_MODULE": "module_that_is_not_there", "TILL_ENV": "production"}
    env.pop("TILL_SKIP_CHECK", None)
    done = subprocess.run(
        [sys.executable, "-m", "till_fastapi", "feed-sql"],
        cwd=ROOT,
        env=env,
        capture_output=True,
        text=True,
        timeout=60,
    )
    assert done.returncode == 0, done.stderr
    assert done.stdout == feed_sql()


def test_a_command_is_required(capsys: pytest.CaptureFixture[str]) -> None:
    with pytest.raises(SystemExit) as info:
        main([])
    assert info.value.code == 2
    assert "the following arguments are required: COMMAND" in capsys.readouterr().err


@needs_postgresql
def test_on_postgresql_the_engine_makes_the_tables_and_can_do_it_again() -> None:
    with database("till_fastapi_test_feed", supabase=True) as engine:
        assert create_feed_tables(engine) is True
        first = snapshot(engine)
        assert create_feed_tables(engine) is True
        assert snapshot(engine) == first
        assert sorted(inspect(engine).get_table_names()) == sorted(FEED_TABLES)
        assert [row[0] for row in first["publication"]] == ["supabase_realtime"] * 2
        assert drop_feed_tables(engine) is True
        assert inspect(engine).get_table_names() == []


@needs_postgresql
def test_on_postgresql_a_connection_runs_in_its_own_transaction() -> None:
    with database("till_fastapi_test_feed", supabase=False) as engine:
        with engine.connect() as connection:
            assert create_feed_tables(connection) is True
            connection.rollback()
        assert inspect(engine).get_table_names() == []
        with engine.connect() as connection:
            assert create_feed_tables(connection) is True
            connection.commit()
        assert sorted(inspect(engine).get_table_names()) == sorted(FEED_TABLES)


@needs_postgresql
def test_on_postgresql_alembic_upgrade_and_downgrade() -> None:
    with database("till_fastapi_test_feed", supabase=False) as engine:
        with engine.begin() as connection:
            upgrade(Operations(MigrationContext.configure(connection)))
        assert sorted(inspect(engine).get_table_names()) == sorted(FEED_TABLES)
        assert snapshot(engine)["publication"] == []
        with engine.begin() as connection:
            downgrade(Operations(MigrationContext.configure(connection)))
        assert inspect(engine).get_table_names() == []


@needs_postgresql
def test_on_postgresql_an_async_engine_runs_the_function_with_run_sync() -> None:
    async def run(url: URL) -> bool:
        engine = create_async_engine(url.set(drivername="postgresql+psycopg_async"))
        try:
            async with engine.begin() as connection:
                return await connection.run_sync(create_feed_tables)
        finally:
            await engine.dispose()

    with database("till_fastapi_test_feed", supabase=False) as engine:
        assert asyncio.run(run(engine.url)) is True
        assert sorted(inspect(engine).get_table_names()) == sorted(FEED_TABLES)
