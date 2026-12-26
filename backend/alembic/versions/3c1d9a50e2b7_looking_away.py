"""a new kind of event: looking away

Revision ID: 3c1d9a50e2b7
Revises: 7b16fb978870
"""

from alembic import op

revision = "3c1d9a50e2b7"
down_revision = "7b16fb978870"
branch_labels = None
depends_on = None

NAME = "ck_drive_events_kind"
OLD = "kind IN ('eyes_closed', 'head_down', 'yawn', 'tired', 'no_face')"
NEW = "kind IN ('eyes_closed', 'head_down', 'looking_away', 'yawn', 'tired', 'no_face')"


def upgrade() -> None:
    op.drop_constraint(op.f(NAME), "drive_events", type_="check")
    op.create_check_constraint(op.f(NAME), "drive_events", NEW)


def downgrade() -> None:
    op.execute("DELETE FROM drive_events WHERE kind = 'looking_away'")
    op.drop_constraint(op.f(NAME), "drive_events", type_="check")
    op.create_check_constraint(op.f(NAME), "drive_events", OLD)
