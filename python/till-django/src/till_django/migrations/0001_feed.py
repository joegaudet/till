"""The tables of the hosted store feed (ADR-0003). Only on PostgreSQL: a no-op on another database.

To put the tables in another database (for example a Supabase project next to an RDS database),
add a database router whose `allow_migrate` gives False for the app label `till` on the default
database, and True on the other one.
"""

from django.db import migrations

from till_django.feed import FEED_SQL, REVERSE_SQL, RunSQLOnPostgreSQL


class Migration(migrations.Migration):
    initial = True

    dependencies = ()

    operations = (RunSQLOnPostgreSQL(sql=list(FEED_SQL), reverse_sql=list(REVERSE_SQL)),)
