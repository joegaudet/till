"""`python -m till_fastapi`: the commands of till-fastapi.

    python -m till_fastapi feed-sql   prints the SQL of the live update tables (ADR-0003)

The commands do not check the env, so they need no `till run` and no `TILL_SKIP_CHECK`.
"""

import argparse
import sys
from collections.abc import Sequence

from till.feed import feed_sql


def parser() -> argparse.ArgumentParser:
    commands = argparse.ArgumentParser(
        prog="python -m till_fastapi", description="The commands of till-fastapi."
    )
    sub = commands.add_subparsers(dest="command", required=True, metavar="COMMAND")
    sub.add_parser(
        "feed-sql",
        help="print the SQL of the Till live update tables",
        description=(
            "Prints the SQL that makes the Till live update tables, with row-level security and "
            "the Supabase Realtime publication. Run it in the SQL editor of a Supabase project."
        ),
    )
    return commands


def main(argv: Sequence[str] | None = None) -> int:
    args = parser().parse_args(argv)
    if args.command == "feed-sql":
        sys.stdout.write(feed_sql())
    return 0
