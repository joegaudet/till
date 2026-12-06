"""till-fastapi gives the same output as till-django: the same browser config tag, byte for byte,
and the same live update tables.

The Ember app reads the tag (`#till-public`), and Supabase Realtime reads the rows of the
tables for the Dovetail store feed. So a FastAPI host and a Django host must give the same
bytes and the same tables.
"""

import importlib
from pathlib import Path
from types import SimpleNamespace
from typing import Any, cast

import django
import pytest
from alembic.operations import Operations
from alembic.runtime.migration import MigrationContext
from django.conf import settings
from django.core.management import call_command
from django.db import connections, migrations
from django.db.backends.base.schema import BaseDatabaseSchemaEditor
from django.db.migrations.state import ProjectState
from django.template import Context, Template
from fastapi.templating import Jinja2Templates
from sqlalchemy import Connection
from till import TillEnv
from till.feed import FEED_SQL, REVERSE_SQL
from till_django.feed import RunSQLOnPostgreSQL

from till_fastapi.feed import create_feed_tables, drop_feed_tables, upgrade
from till_fastapi.templates import setup_templates

from . import mailgun_gen
from .postgres import DATABASE_URL, database, needs_postgresql, snapshot, url

DJANGO_DATABASE = "till_fastapi_test_django"


def django_databases() -> dict[str, dict[str, Any]]:
    databases: dict[str, dict[str, Any]] = {
        "default": {"ENGINE": "django.db.backends.sqlite3", "NAME": ":memory:"}
    }
    if DATABASE_URL:
        server = url()
        databases["postgresql"] = {
            "ENGINE": "django.db.backends.postgresql",
            "NAME": DJANGO_DATABASE,
            "USER": server.username or "",
            "PASSWORD": server.password or "",
            "HOST": server.host or "",
            "PORT": str(server.port or ""),
        }
    return databases


@pytest.fixture(scope="module", autouse=True)
def django_app() -> None:
    """Django with till_django, as in the tests of till-django."""
    if not settings.configured:
        settings.configure(
            SECRET_KEY="till-fastapi-tests",
            USE_TZ=True,
            INSTALLED_APPS=["till_django"],
            DATABASES=django_databases(),
            TEMPLATES=[{"BACKEND": "django.template.backends.django.DjangoTemplates"}],
            TILL_ENV_MODULE="tests.till_gen",
        )
        django.setup()


@pytest.fixture
def jinja(tmp_path: Path) -> Jinja2Templates:
    templates = Jinja2Templates(directory=tmp_path)
    setup_templates(templates)
    return templates


def both(jinja: Jinja2Templates, other: TillEnv | None = None) -> tuple[str, str]:
    """The tag from till-django and from till-fastapi, of the project env or of `other`."""
    if other is None:
        return (
            Template("{% load till %}{% till_public_config %}").render(Context()),
            jinja.env.from_string("{{ till_public_config() }}").render(),
        )
    return (
        Template("{% load till %}{% till_public_config other %}").render(Context({"other": other})),
        jinja.env.from_string("{{ till_public_config(other) }}").render(other=other),
    )


@pytest.mark.parametrize(
    "values",
    [
        {},
        {
            "CHECKOUT_MODE": "embedded",
            "SAMPLE_RATE": "1e21",
            "SENTRY_DSN": "https://k@o1.ingest.sentry.io/2",
        },
        {"MOTD": "</script><script>alert(1)</script> & more \u2028 \u00e9 \U0001f600 \"q\" 'a'"},
        {"SAMPLE_RATE": "-0.000001", "SESSION_SECRET": "s3cr3t-session-value"},
    ],
)
def test_the_tag_is_the_tag_of_till_django(
    values: dict[str, str], jinja: Jinja2Templates, monkeypatch: pytest.MonkeyPatch
) -> None:
    for name, value in values.items():
        monkeypatch.setenv(name, value)
    from_django, from_fastapi = both(jinja)
    assert from_fastapi == from_django
    assert from_fastapi.startswith('<script type="application/json" id="till-public">{')
    assert "s3cr3t" not in from_fastapi


def test_the_tag_of_another_env_is_the_tag_of_till_django(
    jinja: Jinja2Templates, monkeypatch: pytest.MonkeyPatch
) -> None:
    monkeypatch.setenv("STRIPE_SECRET_KEY", "sk_live_1")
    monkeypatch.setenv("MAILGUN_API_KEY", "key-1")
    from_django, from_fastapi = both(jinja, mailgun_gen.env)
    assert from_fastapi == from_django
    assert (
        from_fastapi
        == '<script type="application/json" id="till-public">{"CHECKOUT_MODE":"hosted"}</script>'
    )


class Recorder:
    """A Django schema editor, a SQLAlchemy connection and `alembic.op` on PostgreSQL, that keep
    each statement."""

    def __init__(self) -> None:
        self.connection = SimpleNamespace(vendor="postgresql", alias="default")
        self.dialect = SimpleNamespace(name="postgresql")
        self.statements: list[str] = []

    def execute(self, sql: str, params: object = None) -> None:
        self.statements.append(sql)

    def exec_driver_sql(self, sql: str) -> None:
        self.statements.append(sql)

    def get_context(self) -> SimpleNamespace:
        return SimpleNamespace(dialect=self.dialect, as_sql=False)


def django_statements(forwards: bool) -> list[str]:
    """The statements of migration 0001 of till-django, on PostgreSQL."""
    migration: type[migrations.Migration] = importlib.import_module(
        "till_django.migrations.0001_feed"
    ).Migration
    [operation] = migration.operations
    assert isinstance(operation, RunSQLOnPostgreSQL)
    recorder = Recorder()
    editor = cast(BaseDatabaseSchemaEditor, recorder)
    state = ProjectState()
    if forwards:
        operation.database_forwards("till", editor, state, state)
    else:
        operation.database_backwards("till", editor, state, state)
    return recorder.statements


def test_the_statements_are_the_statements_of_the_django_migration() -> None:
    assert django_statements(forwards=True) == list(FEED_SQL)
    assert django_statements(forwards=False) == list(REVERSE_SQL)

    engine = Recorder()
    create_feed_tables(cast(Connection, engine))
    assert engine.statements == django_statements(forwards=True)
    engine.statements.clear()
    drop_feed_tables(cast(Connection, engine))
    assert engine.statements == django_statements(forwards=False)

    alembic = Recorder()
    upgrade(alembic)
    assert alembic.statements == django_statements(forwards=True)


def tables_of_django(supabase: bool) -> dict[str, list[tuple[Any, ...]]]:
    """The catalog rows of the tables that `manage.py migrate till` makes."""
    with database(DJANGO_DATABASE, supabase=supabase) as engine:
        try:
            call_command("migrate", "till", database="postgresql", verbosity=0)
        finally:
            connections["postgresql"].close()
        return snapshot(engine)


def tables_of_fastapi(supabase: bool, alembic: bool) -> dict[str, list[tuple[Any, ...]]]:
    """The catalog rows of the tables that `create_feed_tables` or `upgrade(op)` makes."""
    with database("till_fastapi_test_parity", supabase=supabase) as engine:
        if alembic:
            with engine.begin() as connection:
                upgrade(Operations(MigrationContext.configure(connection)))
        else:
            create_feed_tables(engine)
        return snapshot(engine)


@needs_postgresql
@pytest.mark.parametrize("supabase", [True, False], ids=["supabase", "plain"])
def test_on_postgresql_the_tables_are_the_tables_of_the_django_migration(supabase: bool) -> None:
    from_django = tables_of_django(supabase)
    assert tables_of_fastapi(supabase, alembic=False) == from_django
    assert tables_of_fastapi(supabase, alembic=True) == from_django

    # The snapshot holds the security of the tables, so the compare covers it.
    assert [row[:3] for row in from_django["tables"]] == [
        ("till_notice", "r", True),
        ("till_public_config", "r", True),
    ]
    assert [row[:2] for row in from_django["policies"]] == [
        ("till_public_config", "till_public_config_read")
    ]
    browser = [row for row in from_django["grants"] if row[1] in ("anon", "authenticated")]
    publication = [row[1] for row in from_django["publication"]]
    if supabase:
        assert browser == [
            ("till_public_config", "anon", "SELECT"),
            ("till_public_config", "authenticated", "SELECT"),
        ]
        assert publication == ["till_notice", "till_public_config"]
    else:
        assert publication == []
