"""The tables of the hosted store feed for live updates (ADR-0003), for SQLAlchemy and Alembic.

The SQL is `FEED_SQL` of `till.feed` (till-core): the same statements as migration 0001 of
till-django. So the tables, the row-level security and the Realtime publication are the same
in each host. This module has no table model of its own: the statements make the tables.

The statements run only on PostgreSQL. On another database, the functions do nothing. Each
statement can run again with no change.

Install the `sqlalchemy` extra: `pip install "till-fastapi[sqlalchemy]"`.
"""

from collections.abc import Iterable, Mapping
from typing import Literal, Protocol

from sqlalchemy import Connection, Engine
from sqlalchemy.engine import Dialect
from till.feed import FEED_SQL, FEED_TABLES, REVERSE_SQL, feed_sql

__all__ = [
    "FEED_SQL",
    "FEED_TABLES",
    "REVERSE_SQL",
    "create_feed_tables",
    "downgrade",
    "drop_feed_tables",
    "feed_sql",
    "include_name",
    "upgrade",
]


def create_feed_tables(bind: Engine | Connection) -> bool:
    """Runs `FEED_SQL` on PostgreSQL. Gives True if the statements ran, False on another database.

    With an `Engine`, the statements run in a transaction of their own. With a `Connection`, they
    run in the transaction of the connection: commit it.
    """
    return _run(bind, FEED_SQL)


def drop_feed_tables(bind: Engine | Connection) -> bool:
    """Runs `REVERSE_SQL` on PostgreSQL: it removes the tables, their policies and their
    publication entries. Gives True if the statements ran, False on another database."""
    return _run(bind, REVERSE_SQL)


def _run(bind: Engine | Connection, statements: Iterable[str]) -> bool:
    if bind.dialect.name != "postgresql":
        return False
    if isinstance(bind, Engine):
        with bind.begin() as connection:
            _execute(connection, statements)
    else:
        _execute(bind, statements)
    return True


def _execute(connection: Connection, statements: Iterable[str]) -> None:
    # The text goes to the driver with no change, as in the Django migration.
    for statement in statements:
        connection.exec_driver_sql(statement)


class _MigrationContext(Protocol):
    @property
    def dialect(self) -> Dialect: ...

    @property
    def as_sql(self) -> bool: ...


class AlembicOperations(Protocol):
    """The part of `alembic.op` that `upgrade` and `downgrade` use."""

    def get_context(self) -> _MigrationContext: ...

    def execute(self, sqltext: str) -> None: ...


def upgrade(op: AlembicOperations) -> None:
    """Makes the tables in an Alembic migration, on PostgreSQL. Give it `alembic.op`.

    It also works in offline mode (`alembic upgrade --sql`): then Alembic writes the SQL.
    """
    _run_op(op, FEED_SQL)


def downgrade(op: AlembicOperations) -> None:
    """Removes the tables in an Alembic migration, on PostgreSQL. Give it `alembic.op`."""
    _run_op(op, REVERSE_SQL)


def _run_op(op: AlembicOperations, statements: Iterable[str]) -> None:
    context = op.get_context()
    if context.dialect.name != "postgresql":
        return
    for statement in statements:
        # In offline mode, Alembic writes a `;` after each statement itself.
        op.execute(statement.removesuffix(";") if context.as_sql else statement)


_ParentName = Literal["schema_name", "table_name", "schema_qualified_table_name"]


def include_name(
    name: str | None, type_: str, parent_names: Mapping[_ParentName, str | None]
) -> bool:
    """For the `include_name` option of Alembic autogenerate: False for the two tables.

    The tables are not in the metadata of the app, so autogenerate would remove them. Give this
    function to `context.configure()` in `env.py` of Alembic.
    """
    if type_ != "table" or name not in FEED_TABLES:
        return True
    return parent_names.get("schema_name") not in (None, "public")
