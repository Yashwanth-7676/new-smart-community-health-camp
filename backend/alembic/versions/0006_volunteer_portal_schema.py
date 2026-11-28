"""Add volunteer skills/emergency profile fields, shift attendance, tasks, and assistance tracking.

Revision ID: 0006_volunteer_portal_schema
Revises: 0005_organizer_operations_schema
Create Date: 2026-11-27 06:45:00
"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "0006_volunteer_portal_schema"
down_revision: str | Sequence[str] | None = "0005_organizer_operations_schema"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    """Apply Step 11 volunteer portal tables and extensions."""
    bind = op.get_bind()

    op.add_column(
        "volunteer_profiles",
        sa.Column("skills", sa.JSON(), server_default="[]", nullable=False),
    )
    op.add_column(
        "volunteer_profiles",
        sa.Column("languages_spoken", sa.JSON(), server_default="[]", nullable=False),
    )
    op.add_column(
        "volunteer_profiles",
        sa.Column("interests", sa.JSON(), server_default="[]", nullable=False),
    )
    op.add_column(
        "volunteer_profiles",
        sa.Column("emergency_contact_encrypted", sa.LargeBinary(), nullable=True),
    )

    op.add_column(
        "camp_volunteer_assignments",
        sa.Column("reporting_time", sa.DateTime(timezone=True), nullable=True),
    )
    op.add_column(
        "camp_volunteer_assignments",
        sa.Column("reporting_instructions", sa.String(length=500), nullable=True),
    )
    assignment_enum = sa.Enum(
        "ASSIGNED",
        "CHECKED_IN",
        "CHECKED_OUT",
        "COMPLETED",
        "CANCELLED",
        name="volunteer_assignment_status_enum",
    )
    if bind.dialect.name == "postgresql":
        assignment_enum.create(bind, checkfirst=True)
    op.add_column(
        "camp_volunteer_assignments",
        sa.Column(
            "assignment_status",
            assignment_enum,
            server_default="ASSIGNED",
            nullable=False,
        ),
    )
    op.add_column(
        "camp_volunteer_assignments",
        sa.Column("checked_in_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.add_column(
        "camp_volunteer_assignments",
        sa.Column("checked_out_at", sa.DateTime(timezone=True), nullable=True),
    )

    op.add_column(
        "camp_registrations",
        sa.Column("assisted_by_volunteer_id", sa.Uuid(), nullable=True),
    )
    op.create_index(
        op.f("ix_camp_registrations_assisted_by_volunteer_id"),
        "camp_registrations",
        ["assisted_by_volunteer_id"],
        unique=False,
    )
    with op.batch_alter_table("camp_registrations") as batch_op:
        batch_op.create_foreign_key(
            op.f("fk_camp_registrations_assisted_by_volunteer_id_users"),
            "users",
            ["assisted_by_volunteer_id"],
            ["id"],
            ondelete="SET NULL",
        )

    op.create_table(
        "volunteer_tasks",
        sa.Column("camp_id", sa.Uuid(), nullable=False),
        sa.Column("assignment_id", sa.Uuid(), nullable=True),
        sa.Column("volunteer_user_id", sa.Uuid(), nullable=False),
        sa.Column("assigned_by_user_id", sa.Uuid(), nullable=True),
        sa.Column("title", sa.String(length=160), nullable=False),
        sa.Column("description", sa.Text(), nullable=False),
        sa.Column("category", sa.String(length=60), nullable=False),
        sa.Column(
            "priority",
            sa.Enum(
                "LOW",
                "MEDIUM",
                "HIGH",
                "URGENT",
                name="volunteer_task_priority_enum",
            ),
            nullable=False,
        ),
        sa.Column(
            "status",
            sa.Enum(
                "PENDING",
                "IN_PROGRESS",
                "COMPLETED",
                "BLOCKED",
                "CANCELLED",
                name="volunteer_task_status_enum",
            ),
            nullable=False,
        ),
        sa.Column("due_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("completed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("issue_note", sa.String(length=500), nullable=True),
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("(CURRENT_TIMESTAMP)"),
            nullable=False,
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("(CURRENT_TIMESTAMP)"),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["assigned_by_user_id"],
            ["users.id"],
            name=op.f("fk_volunteer_tasks_assigned_by_user_id_users"),
            ondelete="SET NULL",
        ),
        sa.ForeignKeyConstraint(
            ["assignment_id"],
            ["camp_volunteer_assignments.id"],
            name=op.f("fk_volunteer_tasks_assignment_id_camp_volunteer_assignments"),
            ondelete="SET NULL",
        ),
        sa.ForeignKeyConstraint(
            ["camp_id"],
            ["health_camps.id"],
            name=op.f("fk_volunteer_tasks_camp_id_health_camps"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["volunteer_user_id"],
            ["users.id"],
            name=op.f("fk_volunteer_tasks_volunteer_user_id_users"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_volunteer_tasks")),
    )
    op.create_index(
        op.f("ix_volunteer_tasks_assignment_id"),
        "volunteer_tasks",
        ["assignment_id"],
        unique=False,
    )
    op.create_index(
        op.f("ix_volunteer_tasks_camp_id"),
        "volunteer_tasks",
        ["camp_id"],
        unique=False,
    )
    op.create_index(
        op.f("ix_volunteer_tasks_status"),
        "volunteer_tasks",
        ["status"],
        unique=False,
    )
    op.create_index(
        op.f("ix_volunteer_tasks_volunteer_user_id"),
        "volunteer_tasks",
        ["volunteer_user_id"],
        unique=False,
    )


def downgrade() -> None:
    """Revert Step 11 volunteer portal tables and extensions."""
    op.drop_index(op.f("ix_volunteer_tasks_volunteer_user_id"), table_name="volunteer_tasks")
    op.drop_index(op.f("ix_volunteer_tasks_status"), table_name="volunteer_tasks")
    op.drop_index(op.f("ix_volunteer_tasks_camp_id"), table_name="volunteer_tasks")
    op.drop_index(op.f("ix_volunteer_tasks_assignment_id"), table_name="volunteer_tasks")
    op.drop_table("volunteer_tasks")

    with op.batch_alter_table("camp_registrations") as batch_op:
        batch_op.drop_constraint(
            op.f("fk_camp_registrations_assisted_by_volunteer_id_users"),
            type_="foreignkey",
        )
    op.drop_index(
        op.f("ix_camp_registrations_assisted_by_volunteer_id"),
        table_name="camp_registrations",
    )
    op.drop_column("camp_registrations", "assisted_by_volunteer_id")

    op.drop_column("camp_volunteer_assignments", "checked_out_at")
    op.drop_column("camp_volunteer_assignments", "checked_in_at")
    op.drop_column("camp_volunteer_assignments", "assignment_status")
    op.drop_column("camp_volunteer_assignments", "reporting_instructions")
    op.drop_column("camp_volunteer_assignments", "reporting_time")

    op.drop_column("volunteer_profiles", "emergency_contact_encrypted")
    op.drop_column("volunteer_profiles", "interests")
    op.drop_column("volunteer_profiles", "languages_spoken")
    op.drop_column("volunteer_profiles", "skills")
