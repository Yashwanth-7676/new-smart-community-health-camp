"""Add missing PRESCRIPTION enum value and align camp_checkin_events.registration_id index."""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import context, op

revision: str = "0020_pg_enum_and_index_fixes"
down_revision: str | Sequence[str] | None = "0019_sms_delivery"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def _drop_unique_constraints_for_column(table_name: str, col_name: str) -> None:
    if context.is_offline_mode():
        op.execute(
            f'ALTER TABLE "{table_name}" DROP CONSTRAINT IF EXISTS "uq_{table_name}_{col_name}"'
        )
        return
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    for uc in inspector.get_unique_constraints(table_name):
        if uc.get("column_names") == [col_name] and uc.get("name"):
            with op.batch_alter_table(table_name) as batch_op:
                batch_op.drop_constraint(uc["name"], type_="unique")


def _has_index(table_name: str, index_name: str) -> bool:
    if context.is_offline_mode():
        return False
    bind = op.get_bind()
    inspector = sa.inspect(bind)
    return any(idx.get("name") == index_name for idx in inspector.get_indexes(table_name))


def upgrade() -> None:
    bind = op.get_bind()
    if bind.dialect.name == "postgresql":
        op.execute(
            "ALTER TYPE notification_category_enum ADD VALUE IF NOT EXISTS 'PRESCRIPTION'"
        )

    _drop_unique_constraints_for_column("camp_checkin_events", "registration_id")
    if not _has_index("camp_checkin_events", "ix_camp_checkin_events_registration_id"):
        op.create_index(
            "ix_camp_checkin_events_registration_id",
            "camp_checkin_events",
            ["registration_id"],
            unique=True,
        )


def downgrade() -> None:
    # Note: PostgreSQL does not support removing individual ENUM values via ALTER TYPE;
    # the 'PRESCRIPTION' value on notification_category_enum is safely retained on downgrade.
    if _has_index("camp_checkin_events", "ix_camp_checkin_events_registration_id"):
        op.drop_index("ix_camp_checkin_events_registration_id", table_name="camp_checkin_events")
    with op.batch_alter_table("camp_checkin_events") as batch_op:
        batch_op.create_unique_constraint(
            "uq_camp_checkin_events_registration_id", ["registration_id"]
        )
