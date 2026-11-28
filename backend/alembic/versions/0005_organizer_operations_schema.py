"""Add organizer profile contact, venue coordinates, camp deadlines, and attendance logs.

Revision ID: 0005_organizer_operations_schema
Revises: 0004_doctor_workspace_schema
Create Date: 2026-11-27 06:25:00
"""

from collections.abc import Sequence

import sqlalchemy as sa

from alembic import op

revision: str = "0005_organizer_operations_schema"
down_revision: str | Sequence[str] | None = "0004_doctor_workspace_schema"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    """Apply Step 10 organizer portal schema extensions."""
    op.add_column(
        "organizer_profiles",
        sa.Column("organization_description", sa.String(length=500), nullable=True),
    )
    op.add_column(
        "organizer_profiles",
        sa.Column("address_line", sa.String(length=255), nullable=True),
    )
    op.add_column(
        "organizer_profiles",
        sa.Column("city", sa.String(length=100), nullable=True),
    )
    op.add_column(
        "organizer_profiles",
        sa.Column("contact_email", sa.String(length=255), nullable=True),
    )

    op.add_column(
        "camp_locations",
        sa.Column("country", sa.String(length=80), nullable=True),
    )
    op.add_column(
        "camp_locations",
        sa.Column("latitude", sa.Float(), nullable=True),
    )
    op.add_column(
        "camp_locations",
        sa.Column("longitude", sa.Float(), nullable=True),
    )
    op.add_column(
        "camp_locations",
        sa.Column("venue_capacity", sa.Integer(), nullable=True),
    )
    op.add_column(
        "camp_locations",
        sa.Column("accessibility_info", sa.String(length=255), nullable=True),
    )
    op.add_column(
        "camp_locations",
        sa.Column("created_by_user_id", sa.Uuid(), nullable=True),
    )
    op.create_index(
        op.f("ix_camp_locations_created_by_user_id"),
        "camp_locations",
        ["created_by_user_id"],
        unique=False,
    )
    with op.batch_alter_table("camp_locations") as batch_op:
        batch_op.create_foreign_key(
            op.f("fk_camp_locations_created_by_user_id_users"),
            "users",
            ["created_by_user_id"],
            ["id"],
            ondelete="SET NULL",
        )

    op.add_column(
        "health_camps",
        sa.Column("registration_deadline", sa.DateTime(timezone=True), nullable=True),
    )
    op.add_column(
        "health_camps",
        sa.Column("contact_info", sa.String(length=255), nullable=True),
    )

    op.add_column(
        "camp_registrations",
        sa.Column("attendance_marked_by", sa.Uuid(), nullable=True),
    )
    op.add_column(
        "camp_registrations",
        sa.Column("attendance_marked_at", sa.DateTime(timezone=True), nullable=True),
    )
    with op.batch_alter_table("camp_registrations") as batch_op:
        batch_op.create_foreign_key(
            op.f("fk_camp_registrations_attendance_marked_by_users"),
            "users",
            ["attendance_marked_by"],
            ["id"],
            ondelete="SET NULL",
        )


def downgrade() -> None:
    """Revert Step 10 organizer portal schema extensions."""
    with op.batch_alter_table("camp_registrations") as batch_op:
        batch_op.drop_constraint(
            op.f("fk_camp_registrations_attendance_marked_by_users"),
            type_="foreignkey",
        )
    op.drop_column("camp_registrations", "attendance_marked_at")
    op.drop_column("camp_registrations", "attendance_marked_by")
    op.drop_column("health_camps", "contact_info")
    op.drop_column("health_camps", "registration_deadline")
    with op.batch_alter_table("camp_locations") as batch_op:
        batch_op.drop_constraint(
            op.f("fk_camp_locations_created_by_user_id_users"), type_="foreignkey"
        )
    op.drop_index(
        op.f("ix_camp_locations_created_by_user_id"),
        table_name="camp_locations",
    )
    op.drop_column("camp_locations", "created_by_user_id")
    op.drop_column("camp_locations", "accessibility_info")
    op.drop_column("camp_locations", "venue_capacity")
    op.drop_column("camp_locations", "longitude")
    op.drop_column("camp_locations", "latitude")
    op.drop_column("camp_locations", "country")
    op.drop_column("organizer_profiles", "contact_email")
    op.drop_column("organizer_profiles", "city")
    op.drop_column("organizer_profiles", "address_line")
    op.drop_column("organizer_profiles", "organization_description")
