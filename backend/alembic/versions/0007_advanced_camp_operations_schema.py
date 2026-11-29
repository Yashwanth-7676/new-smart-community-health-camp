"""Add camp lifecycle states, history, checklists, operational issues, and venue facilities.

Revision ID: 0007_camp_ops
Revises: 0006_volunteer_portal_schema
Create Date: 2026-11-27 07:00:00
"""

from collections.abc import Sequence

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

revision: str = "0007_camp_ops"
down_revision: str | Sequence[str] | None = "0006_volunteer_portal_schema"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    """Apply Step 12 advanced camp operations tables and columns."""
    bind = op.get_bind()
    is_postgresql = bind.dialect.name == "postgresql"

    op.add_column(
        "camp_locations",
        sa.Column("district", sa.String(length=100), nullable=True),
    )
    op.add_column(
        "camp_locations",
        sa.Column("facilities", sa.JSON(), server_default="[]", nullable=False),
    )
    op.add_column(
        "camp_locations",
        sa.Column(
            "status",
            sa.String(length=32),
            server_default="ACTIVE",
            nullable=False,
        ),
    )

    op.add_column(
        "health_camps",
        sa.Column("category", sa.String(length=80), nullable=True),
    )
    op.add_column(
        "health_camps",
        sa.Column("required_facilities", sa.JSON(), server_default="[]", nullable=False),
    )
    op.add_column(
        "health_camps",
        sa.Column("operational_instructions", sa.Text(), nullable=True),
    )
    op.add_column(
        "health_camps",
        sa.Column("registration_open_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.add_column(
        "health_camps",
        sa.Column("cancellation_reason", sa.String(length=500), nullable=True),
    )

    lifecycle_values = (
        "DRAFT",
        "PENDING_APPROVAL",
        "APPROVED",
        "SCHEDULED",
        "REGISTRATION_OPEN",
        "REGISTRATION_CLOSED",
        "IN_PROGRESS",
        "COMPLETED",
        "CANCELLED",
    )
    lifecycle_enum = (
        postgresql.ENUM(
            *lifecycle_values,
            name="camp_lifecycle_state_enum",
            create_type=False,
        )
        if is_postgresql
        else sa.Enum(*lifecycle_values, name="camp_lifecycle_state_enum")
    )
    if is_postgresql:
        lifecycle_enum.create(bind, checkfirst=True)
    op.add_column(
        "health_camps",
        sa.Column(
            "lifecycle_state",
            lifecycle_enum,
            server_default="REGISTRATION_OPEN",
            nullable=False,
        ),
    )
    op.create_index(
        op.f("ix_health_camps_lifecycle_state"),
        "health_camps",
        ["lifecycle_state"],
        unique=False,
    )

    op.create_table(
        "camp_lifecycle_history",
        sa.Column("camp_id", sa.Uuid(), nullable=False),
        sa.Column("from_state", lifecycle_enum, nullable=True),
        sa.Column("to_state", lifecycle_enum, nullable=False),
        sa.Column("changed_by_user_id", sa.Uuid(), nullable=True),
        sa.Column("reason", sa.String(length=500), nullable=True),
        sa.Column("changed_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.ForeignKeyConstraint(
            ["camp_id"],
            ["health_camps.id"],
            name=op.f("fk_camp_lifecycle_history_camp_id_health_camps"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["changed_by_user_id"],
            ["users.id"],
            name=op.f("fk_camp_lifecycle_history_changed_by_user_id_users"),
            ondelete="SET NULL",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_camp_lifecycle_history")),
    )
    op.create_index(
        op.f("ix_camp_lifecycle_history_camp_id"),
        "camp_lifecycle_history",
        ["camp_id"],
        unique=False,
    )
    op.create_index(
        op.f("ix_camp_lifecycle_history_changed_at"),
        "camp_lifecycle_history",
        ["changed_at"],
        unique=False,
    )

    op.create_table(
        "camp_checklist_items",
        sa.Column("camp_id", sa.Uuid(), nullable=False),
        sa.Column(
            "phase",
            sa.Enum(
                "BEFORE_CAMP",
                "DURING_CAMP",
                "AFTER_CAMP",
                name="checklist_phase_enum",
            ),
            nullable=False,
        ),
        sa.Column("title", sa.String(length=160), nullable=False),
        sa.Column("description", sa.String(length=500), nullable=True),
        sa.Column("responsible_user_id", sa.Uuid(), nullable=True),
        sa.Column("is_completed", sa.Boolean(), nullable=False),
        sa.Column("completed_by_user_id", sa.Uuid(), nullable=True),
        sa.Column("completed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("due_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("notes", sa.String(length=500), nullable=True),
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
            ["camp_id"],
            ["health_camps.id"],
            name=op.f("fk_camp_checklist_items_camp_id_health_camps"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["completed_by_user_id"],
            ["users.id"],
            name=op.f("fk_camp_checklist_items_completed_by_user_id_users"),
            ondelete="SET NULL",
        ),
        sa.ForeignKeyConstraint(
            ["responsible_user_id"],
            ["users.id"],
            name=op.f("fk_camp_checklist_items_responsible_user_id_users"),
            ondelete="SET NULL",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_camp_checklist_items")),
    )
    op.create_index(
        op.f("ix_camp_checklist_items_camp_id"),
        "camp_checklist_items",
        ["camp_id"],
        unique=False,
    )
    op.create_index(
        op.f("ix_camp_checklist_items_phase"),
        "camp_checklist_items",
        ["phase"],
        unique=False,
    )
    op.create_index(
        op.f("ix_camp_checklist_items_responsible_user_id"),
        "camp_checklist_items",
        ["responsible_user_id"],
        unique=False,
    )

    issue_status_enum = sa.Enum(
        "OPEN",
        "ACKNOWLEDGED",
        "IN_PROGRESS",
        "RESOLVED",
        "CLOSED",
        name="camp_issue_status_enum",
    )
    op.create_table(
        "camp_operational_issues",
        sa.Column("camp_id", sa.Uuid(), nullable=False),
        sa.Column("reported_by_user_id", sa.Uuid(), nullable=True),
        sa.Column("assigned_to_user_id", sa.Uuid(), nullable=True),
        sa.Column(
            "category",
            sa.Enum(
                "EQUIPMENT",
                "STAFFING",
                "VENUE",
                "REGISTRATION",
                "SCHEDULING",
                "SAFETY",
                "OTHER",
                name="camp_issue_category_enum",
            ),
            nullable=False,
        ),
        sa.Column("title", sa.String(length=160), nullable=False),
        sa.Column("description", sa.Text(), nullable=False),
        sa.Column(
            "priority",
            sa.Enum(
                "LOW",
                "MEDIUM",
                "HIGH",
                "CRITICAL",
                name="camp_issue_priority_enum",
            ),
            nullable=False,
        ),
        sa.Column("status", issue_status_enum, nullable=False),
        sa.Column("resolution_notes", sa.String(length=500), nullable=True),
        sa.Column("resolved_at", sa.DateTime(timezone=True), nullable=True),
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
            ["assigned_to_user_id"],
            ["users.id"],
            name=op.f("fk_camp_operational_issues_assigned_to_user_id_users"),
            ondelete="SET NULL",
        ),
        sa.ForeignKeyConstraint(
            ["camp_id"],
            ["health_camps.id"],
            name=op.f("fk_camp_operational_issues_camp_id_health_camps"),
            ondelete="CASCADE",
        ),
        sa.ForeignKeyConstraint(
            ["reported_by_user_id"],
            ["users.id"],
            name=op.f("fk_camp_operational_issues_reported_by_user_id_users"),
            ondelete="SET NULL",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_camp_operational_issues")),
    )
    op.create_index(
        op.f("ix_camp_operational_issues_assigned_to_user_id"),
        "camp_operational_issues",
        ["assigned_to_user_id"],
        unique=False,
    )
    op.create_index(
        op.f("ix_camp_operational_issues_camp_id"),
        "camp_operational_issues",
        ["camp_id"],
        unique=False,
    )
    op.create_index(
        op.f("ix_camp_operational_issues_status"),
        "camp_operational_issues",
        ["status"],
        unique=False,
    )

    op.create_table(
        "camp_issue_history",
        sa.Column("issue_id", sa.Uuid(), nullable=False),
        sa.Column("changed_by_user_id", sa.Uuid(), nullable=True),
        sa.Column("from_status", issue_status_enum, nullable=True),
        sa.Column("to_status", issue_status_enum, nullable=False),
        sa.Column("note", sa.String(length=500), nullable=True),
        sa.Column("changed_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.ForeignKeyConstraint(
            ["changed_by_user_id"],
            ["users.id"],
            name=op.f("fk_camp_issue_history_changed_by_user_id_users"),
            ondelete="SET NULL",
        ),
        sa.ForeignKeyConstraint(
            ["issue_id"],
            ["camp_operational_issues.id"],
            name=op.f("fk_camp_issue_history_issue_id_camp_operational_issues"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_camp_issue_history")),
    )
    op.create_index(
        op.f("ix_camp_issue_history_issue_id"),
        "camp_issue_history",
        ["issue_id"],
        unique=False,
    )


def downgrade() -> None:
    """Revert Step 12 advanced camp operations tables and columns."""
    op.drop_index(op.f("ix_camp_issue_history_issue_id"), table_name="camp_issue_history")
    op.drop_table("camp_issue_history")

    op.drop_index(
        op.f("ix_camp_operational_issues_status"), table_name="camp_operational_issues"
    )
    op.drop_index(
        op.f("ix_camp_operational_issues_camp_id"), table_name="camp_operational_issues"
    )
    op.drop_index(
        op.f("ix_camp_operational_issues_assigned_to_user_id"),
        table_name="camp_operational_issues",
    )
    op.drop_table("camp_operational_issues")

    op.drop_index(
        op.f("ix_camp_checklist_items_responsible_user_id"),
        table_name="camp_checklist_items",
    )
    op.drop_index(
        op.f("ix_camp_checklist_items_phase"), table_name="camp_checklist_items"
    )
    op.drop_index(
        op.f("ix_camp_checklist_items_camp_id"), table_name="camp_checklist_items"
    )
    op.drop_table("camp_checklist_items")

    op.drop_index(
        op.f("ix_camp_lifecycle_history_changed_at"),
        table_name="camp_lifecycle_history",
    )
    op.drop_index(
        op.f("ix_camp_lifecycle_history_camp_id"),
        table_name="camp_lifecycle_history",
    )
    op.drop_table("camp_lifecycle_history")

    op.drop_index(op.f("ix_health_camps_lifecycle_state"), table_name="health_camps")
    op.drop_column("health_camps", "lifecycle_state")
    op.drop_column("health_camps", "cancellation_reason")
    op.drop_column("health_camps", "registration_open_at")
    op.drop_column("health_camps", "operational_instructions")
    op.drop_column("health_camps", "required_facilities")
    op.drop_column("health_camps", "category")

    op.drop_column("camp_locations", "status")
    op.drop_column("camp_locations", "facilities")
    op.drop_column("camp_locations", "district")

    bind = op.get_bind()
    if bind.dialect.name == "postgresql":
        postgresql.ENUM(
            name="camp_lifecycle_state_enum",
            create_type=False,
        ).drop(bind, checkfirst=True)
