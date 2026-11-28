"""Add QR digital camp passes, check-in events, queue tracking, and check-in audits."""

from collections.abc import Sequence

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

revision: str = "0008_qr_digital_checkin_schema"
down_revision: str | Sequence[str] | None = "0007_advanced_camp_operations_schema"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    bind = op.get_bind()
    is_pg = bind.dialect.name == "postgresql"

    queue_enum = postgresql.ENUM(
        "REGISTERED",
        "CHECKED_IN",
        "WAITING",
        "IN_SERVICE",
        "COMPLETED",
        "CANCELLED",
        name="camp_queue_status_enum",
        create_type=False,
    )
    pass_enum = postgresql.ENUM(
        "ACTIVE",
        "USED",
        "REVOKED",
        "EXPIRED",
        name="camp_pass_status_enum",
        create_type=False,
    )
    audit_enum = postgresql.ENUM(
        "PASS_ISSUED",
        "PASS_REGENERATED",
        "PASS_REVOKED",
        "CHECKED_IN",
        "MANUAL_CHECKIN",
        "SCAN_REJECTED",
        "QUEUE_UPDATED",
        "ATTENDANCE_CORRECTED",
        name="checkin_audit_action_enum",
        create_type=False,
    )

    if is_pg:
        queue_enum.create(bind, checkfirst=True)
        pass_enum.create(bind, checkfirst=True)
        audit_enum.create(bind, checkfirst=True)

    op.add_column(
        "camp_registrations",
        sa.Column("queue_number", sa.String(length=24), nullable=True),
    )
    op.add_column(
        "camp_registrations",
        sa.Column(
            "queue_status",
            queue_enum if is_pg else sa.String(length=32),
            server_default="REGISTERED",
            nullable=False,
        ),
    )
    op.add_column(
        "camp_registrations",
        sa.Column("checked_in_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.create_index(
        op.f("ix_camp_registrations_queue_status"),
        "camp_registrations",
        ["queue_status"],
        unique=False,
    )

    op.create_table(
        "camp_digital_passes",
        sa.Column("id", sa.UUID(), nullable=False),
        sa.Column("registration_id", sa.UUID(), nullable=False),
        sa.Column("camp_id", sa.UUID(), nullable=False),
        sa.Column("patient_user_id", sa.UUID(), nullable=False),
        sa.Column("pass_code", sa.String(length=24), nullable=False),
        sa.Column("token_hash", sa.String(length=128), nullable=False),
        sa.Column("encrypted_qr_payload", sa.Text(), nullable=False),
        sa.Column(
            "status",
            pass_enum if is_pg else sa.String(length=24),
            server_default="ACTIVE",
            nullable=False,
        ),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("revoked_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("used_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["registration_id"], ["camp_registrations.id"], ondelete="CASCADE"
        ),
        sa.ForeignKeyConstraint(
            ["camp_id"], ["health_camps.id"], ondelete="CASCADE"
        ),
        sa.ForeignKeyConstraint(
            ["patient_user_id"], ["users.id"], ondelete="CASCADE"
        ),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("pass_code"),
        sa.UniqueConstraint("token_hash"),
    )
    op.create_index(
        op.f("ix_camp_digital_passes_registration_id"),
        "camp_digital_passes",
        ["registration_id"],
        unique=False,
    )
    op.create_index(
        op.f("ix_camp_digital_passes_camp_id"),
        "camp_digital_passes",
        ["camp_id"],
        unique=False,
    )
    op.create_index(
        op.f("ix_camp_digital_passes_patient_user_id"),
        "camp_digital_passes",
        ["patient_user_id"],
        unique=False,
    )
    op.create_index(
        op.f("ix_camp_digital_passes_token_hash"),
        "camp_digital_passes",
        ["token_hash"],
        unique=True,
    )
    op.create_index(
        op.f("ix_camp_digital_passes_status"),
        "camp_digital_passes",
        ["status"],
        unique=False,
    )

    op.create_table(
        "camp_checkin_events",
        sa.Column("id", sa.UUID(), nullable=False),
        sa.Column("camp_id", sa.UUID(), nullable=False),
        sa.Column("registration_id", sa.UUID(), nullable=False),
        sa.Column("pass_id", sa.UUID(), nullable=True),
        sa.Column("checked_in_by_user_id", sa.UUID(), nullable=True),
        sa.Column(
            "method",
            sa.String(length=32),
            server_default="QR_SCAN",
            nullable=False,
        ),
        sa.Column("queue_number", sa.String(length=24), nullable=False),
        sa.Column(
            "checked_in_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.Column(
            "is_reversed",
            sa.Boolean(),
            server_default=sa.false(),
            nullable=False,
        ),
        sa.Column("correction_reason", sa.String(length=300), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["camp_id"], ["health_camps.id"], ondelete="CASCADE"
        ),
        sa.ForeignKeyConstraint(
            ["registration_id"], ["camp_registrations.id"], ondelete="CASCADE"
        ),
        sa.ForeignKeyConstraint(
            ["pass_id"], ["camp_digital_passes.id"], ondelete="SET NULL"
        ),
        sa.ForeignKeyConstraint(
            ["checked_in_by_user_id"], ["users.id"], ondelete="SET NULL"
        ),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("registration_id"),
    )
    op.create_index(
        op.f("ix_camp_checkin_events_camp_id"),
        "camp_checkin_events",
        ["camp_id"],
        unique=False,
    )
    op.create_index(
        op.f("ix_camp_checkin_events_registration_id"),
        "camp_checkin_events",
        ["registration_id"],
        unique=True,
    )
    op.create_index(
        op.f("ix_camp_checkin_events_checked_in_by_user_id"),
        "camp_checkin_events",
        ["checked_in_by_user_id"],
        unique=False,
    )

    op.create_table(
        "camp_checkin_audits",
        sa.Column("id", sa.UUID(), nullable=False),
        sa.Column("camp_id", sa.UUID(), nullable=True),
        sa.Column("registration_id", sa.UUID(), nullable=True),
        sa.Column("event_id", sa.UUID(), nullable=True),
        sa.Column("actor_user_id", sa.UUID(), nullable=True),
        sa.Column(
            "action",
            audit_enum if is_pg else sa.String(length=32),
            nullable=False,
        ),
        sa.Column("outcome", sa.String(length=32), nullable=False),
        sa.Column("detail", sa.String(length=500), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["camp_id"], ["health_camps.id"], ondelete="CASCADE"
        ),
        sa.ForeignKeyConstraint(
            ["registration_id"], ["camp_registrations.id"], ondelete="CASCADE"
        ),
        sa.ForeignKeyConstraint(
            ["event_id"], ["camp_checkin_events.id"], ondelete="SET NULL"
        ),
        sa.ForeignKeyConstraint(
            ["actor_user_id"], ["users.id"], ondelete="SET NULL"
        ),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        op.f("ix_camp_checkin_audits_camp_id"),
        "camp_checkin_audits",
        ["camp_id"],
        unique=False,
    )
    op.create_index(
        op.f("ix_camp_checkin_audits_registration_id"),
        "camp_checkin_audits",
        ["registration_id"],
        unique=False,
    )
    op.create_index(
        op.f("ix_camp_checkin_audits_created_at"),
        "camp_checkin_audits",
        ["created_at"],
        unique=False,
    )


def downgrade() -> None:
    bind = op.get_bind()
    is_pg = bind.dialect.name == "postgresql"

    op.drop_table("camp_checkin_audits")
    op.drop_table("camp_checkin_events")
    op.drop_table("camp_digital_passes")

    op.drop_index(
        op.f("ix_camp_registrations_queue_status"),
        table_name="camp_registrations",
    )
    op.drop_column("camp_registrations", "checked_in_at")
    op.drop_column("camp_registrations", "queue_status")
    op.drop_column("camp_registrations", "queue_number")

    if is_pg:
        sa.Enum(name="checkin_audit_action_enum").drop(bind, checkfirst=True)
        sa.Enum(name="camp_pass_status_enum").drop(bind, checkfirst=True)
        sa.Enum(name="camp_queue_status_enum").drop(bind, checkfirst=True)
