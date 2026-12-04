"""`manage.py till_feed_sql`: prints the SQL of the live update tables (ADR-0003)."""

from typing import Any

from django.core.management.base import BaseCommand

from ...feed import feed_sql


class Command(BaseCommand):
    help = (
        "Prints the SQL that makes the Till live update tables, with row-level security and the "
        "Supabase Realtime publication. Run it in the SQL editor of a Supabase project."
    )

    def handle(self, *args: Any, **options: Any) -> None:
        self.stdout.write(feed_sql(), ending="")
