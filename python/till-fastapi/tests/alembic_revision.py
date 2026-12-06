"""A revision of an app, as in the README. mypy checks that `alembic.op` fits the functions.

Revision ID: till_feed
Revises:
"""

from alembic import op

from till_fastapi import feed

revision = "till_feed"
down_revision: str | None = None


def upgrade() -> None:
    feed.upgrade(op)


def downgrade() -> None:
    feed.downgrade(op)
