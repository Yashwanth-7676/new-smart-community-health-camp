"""Add SMS delivery metadata, phone verification, and shared worker limits."""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "0019_sms_delivery"
down_revision: str | Sequence[str] | None = "0018_pg_constraints_audit_len"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    op.add_column("users", sa.Column("phone_lookup_hash", sa.String(64), nullable=True))
    op.add_column(
        "users",
        sa.Column("phone_verified_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.create_index(
        op.f("ix_users_phone_lookup_hash"),
        "users",
        ["phone_lookup_hash"],
        unique=False,
    )

    op.add_column(
        "notification_preferences",
        sa.Column("sms_enabled", sa.Boolean(), server_default=sa.false(), nullable=False),
    )
    op.add_column(
        "notification_preferences",
        sa.Column(
            "sms_reminders_enabled",
            sa.Boolean(),
            server_default=sa.false(),
            nullable=False,
        ),
    )

    with op.batch_alter_table("scheduled_reminder_jobs") as batch_op:
        batch_op.add_column(sa.Column("camp_registration_id", sa.Uuid(), nullable=True))
        batch_op.create_foreign_key(
            op.f(
                "fk_scheduled_reminder_jobs_camp_registration_id_camp_registrations"
            ),
            "camp_registrations",
            ["camp_registration_id"],
            ["id"],
            ondelete="CASCADE",
        )
    op.create_index(
        op.f("ix_scheduled_reminder_jobs_camp_registration_id"),
        "scheduled_reminder_jobs",
        ["camp_registration_id"],
        unique=False,
    )
    with op.batch_alter_table("notification_deliveries") as batch_op:
        batch_op.add_column(sa.Column("scheduled_job_id", sa.Uuid(), nullable=True))
        batch_op.add_column(sa.Column("template_key", sa.String(80), nullable=True))
        batch_op.add_column(sa.Column("provider_name", sa.String(40), nullable=True))
        batch_op.add_column(
            sa.Column("provider_response_code", sa.String(40), nullable=True)
        )
        batch_op.add_column(sa.Column("masked_recipient", sa.String(32), nullable=True))
        batch_op.add_column(
            sa.Column("next_attempt_at", sa.DateTime(timezone=True), nullable=True)
        )
        batch_op.add_column(
            sa.Column("dead_lettered_at", sa.DateTime(timezone=True), nullable=True)
        )
        batch_op.create_foreign_key(
            op.f("fk_notification_deliveries_scheduled_job_id_scheduled_reminder_jobs"),
            "scheduled_reminder_jobs",
            ["scheduled_job_id"],
            ["id"],
            ondelete="CASCADE",
        )
        batch_op.create_unique_constraint(
            op.f("uq_notification_deliveries_scheduled_job_id"),
            ["scheduled_job_id"],
        )
    op.create_index(
        op.f("ix_notification_deliveries_next_attempt_at"),
        "notification_deliveries",
        ["next_attempt_at"],
        unique=False,
    )
    op.create_table(
        "phone_verification_challenges",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("phone_lookup_hash", sa.String(64), nullable=False),
        sa.Column("token_hash", sa.String(64), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("attempt_count", sa.Integer(), server_default="0", nullable=False),
        sa.Column("consumed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("token_hash"),
    )
    op.create_index(
        op.f("ix_phone_verification_challenges_user_id"),
        "phone_verification_challenges",
        ["user_id"],
        unique=False,
    )

    op.create_table(
        "sms_rate_limit_buckets",
        sa.Column("bucket_key", sa.String(180), nullable=False),
        sa.Column("token_balance", sa.Float(), nullable=False),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.PrimaryKeyConstraint("bucket_key"),
    )


def downgrade() -> None:
    op.drop_table("sms_rate_limit_buckets")
    op.drop_index(
        op.f("ix_phone_verification_challenges_user_id"),
        table_name="phone_verification_challenges",
    )
    op.drop_table("phone_verification_challenges")

    op.drop_index(
        op.f("ix_notification_deliveries_next_attempt_at"),
        table_name="notification_deliveries",
    )
    with op.batch_alter_table("notification_deliveries") as batch_op:
        batch_op.drop_constraint(
            op.f("uq_notification_deliveries_scheduled_job_id"),
            type_="unique",
        )
        batch_op.drop_constraint(
            op.f(
                "fk_notification_deliveries_scheduled_job_id_scheduled_reminder_jobs"
            ),
            type_="foreignkey",
        )
        for column in (
            "dead_lettered_at",
            "next_attempt_at",
            "masked_recipient",
            "provider_response_code",
            "provider_name",
            "template_key",
            "scheduled_job_id",
        ):
            batch_op.drop_column(column)

    op.drop_index(
        op.f("ix_scheduled_reminder_jobs_camp_registration_id"),
        table_name="scheduled_reminder_jobs",
    )
    with op.batch_alter_table("scheduled_reminder_jobs") as batch_op:
        batch_op.drop_constraint(
            op.f(
                "fk_scheduled_reminder_jobs_camp_registration_id_camp_registrations"
            ),
            type_="foreignkey",
        )
        batch_op.drop_column("camp_registration_id")

    op.drop_column("notification_preferences", "sms_reminders_enabled")
    op.drop_column("notification_preferences", "sms_enabled")
    op.drop_index(op.f("ix_users_phone_lookup_hash"), table_name="users")
    op.drop_column("users", "phone_verified_at")
    op.drop_column("users", "phone_lookup_hash")
