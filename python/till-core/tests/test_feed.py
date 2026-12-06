"""The SQL of the live update tables (ADR-0003). Each host runs these statements."""

import re

from till.feed import FEED_SQL, FEED_TABLES, REVERSE_SQL, feed_sql


def flat(sql: str) -> str:
    """The SQL on one line, with one space between words."""
    return re.sub(r"\s+", " ", sql).strip()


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


def test_the_feed_tables_are_the_tables_of_the_sql() -> None:
    assert FEED_TABLES == ("till_public_config", "till_notice")
    sql = flat(feed_sql())
    for table in FEED_TABLES:
        assert f"create table if not exists public.{table} (" in sql
        assert f"drop table if exists public.{table};" in REVERSE_SQL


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


def test_feed_sql_is_the_statements_as_one_script() -> None:
    assert feed_sql() == "\n\n".join(FEED_SQL) + "\n"
