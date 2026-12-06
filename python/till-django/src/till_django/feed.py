"""The tables of the hosted store feed for live updates (ADR-0003), in Django.

The SQL is in `till.feed` (till-core), so each host makes the same tables. Migration 0001 runs
`FEED_SQL` with `RunSQLOnPostgreSQL`. See `till.feed` for the tables, the row-level security and
the Supabase roles and publication.

After the first release of till-django, do not change these statements: add statements and a
new migration.
"""

from django.db import migrations
from django.db.backends.base.schema import BaseDatabaseSchemaEditor
from django.db.migrations.state import ProjectState
from till.feed import FEED_SQL, REVERSE_SQL, feed_sql

__all__ = ["FEED_SQL", "REVERSE_SQL", "RunSQLOnPostgreSQL", "feed_sql"]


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
