"""Add Step 16 prescription lifecycle, structured medication details, and immutable versioning."""

from collections.abc import Sequence

import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

from alembic import op

revision: str = "0011_advanced_prescription_management_schema"
down_revision: str | Sequence[str] | None = "0010_advanced_clinical_records_schema"
branch_labels: str | Sequence[str] | None = None
depends_on: str | Sequence[str] | None = None


def upgrade() -> None:
    bind = op.get_bind()
    is_pg = bind.dialect.name == "postgresql"

    rx_status_enum = postgresql.ENUM(
        "DRAFT",
        "ISSUED",
        "AMENDED",
        "CANCELLED",
        "EXPIRED",
        name="prescription_status_enum",
        create_type=False,
    )
    if is_pg:
        rx_status_enum.create(bind, checkfirst=True)

    rx_status_col = (
        rx_status_enum
        if is_pg
        else sa.Enum(
            "DRAFT",
            "ISSUED",
            "AMENDED",
            "CANCELLED",
            "EXPIRED",
            name="prescription_status_enum",
        )
    )

    # Extend prescriptions
    op.add_column(
        "prescriptions",
        sa.Column("status", rx_status_col, server_default="ISSUED", nullable=False),
    )
    op.add_column(
        "prescriptions",
        sa.Column("version_number", sa.Integer(), server_default="1", nullable=False),
    )
    op.add_column(
        "prescriptions",
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.add_column(
        "prescriptions",
        sa.Column("clinician_notes_encrypted", sa.LargeBinary(), nullable=True),
    )
    op.add_column(
        "prescriptions",
        sa.Column("amendment_reason", sa.String(length=255), nullable=True),
    )
    op.add_column(
        "prescriptions",
        sa.Column("amended_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.add_column(
        "prescriptions",
        sa.Column("cancellation_reason", sa.String(length=255), nullable=True),
    )
    op.add_column(
        "prescriptions",
        sa.Column("cancelled_at", sa.DateTime(timezone=True), nullable=True),
    )
    op.add_column(
        "prescriptions",
        sa.Column("cancelled_by_user_id", sa.Uuid(), nullable=True),
    )
    if is_pg:
        op.create_foreign_key(
            "fk_prescriptions_cancelled_by",
            "prescriptions",
            "users",
            ["cancelled_by_user_id"],
            ["id"],
            ondelete="SET NULL",
        )

    # Extend prescription_items
    op.add_column(
        "prescription_items",
        sa.Column("strength", sa.String(length=80), nullable=True),
    )
    op.add_column(
        "prescription_items",
        sa.Column("formulation", sa.String(length=60), nullable=True),
    )
    op.add_column(
        "prescription_items",
        sa.Column("dose_amount", sa.String(length=40), nullable=True),
    )
    op.add_column(
        "prescription_items",
        sa.Column("dose_unit", sa.String(length=40), nullable=True),
    )
    op.add_column(
        "prescription_items",
        sa.Column("quantity", sa.String(length=60), nullable=True),
    )
    op.add_column(
        "prescription_items",
        sa.Column("item_notes", sa.String(length=255), nullable=True),
    )

    # Prescription versions snapshot table
    op.create_table(
        "prescription_versions",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("prescription_id", sa.Uuid(), nullable=False),
        sa.Column("version_number", sa.Integer(), nullable=False),
        sa.Column("status", rx_status_col, nullable=False),
        sa.Column("general_instructions", sa.Text(), nullable=True),
        sa.Column("items_snapshot_json", sa.Text(), nullable=False),
        sa.Column("edited_by_user_id", sa.Uuid(), nullable=True),
        sa.Column("change_reason", sa.String(length=255), nullable=True),
        sa.Column("recorded_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["prescription_id"], ["prescriptions.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["edited_by_user_id"], ["users.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        op.f("ix_prescription_versions_prescription_id"),
        "prescription_versions",
        ["prescription_id"],
        unique=False,
    )


def downgrade() -> None:
    bind = op.get_bind()
    is_pg = bind.dialect.name == "postgresql"

    op.drop_table("prescription_versions")

    op.drop_column("prescription_items", "item_notes")
    op.drop_column("prescription_items", "quantity")
    op.drop_column("prescription_items", "dose_unit")
    op.drop_column("prescription_items", "dose_amount")
    op.drop_column("prescription_items", "formulation")
    op.drop_column("prescription_items", "strength")

    if is_pg:
        op.drop_constraint(
            "fk_prescriptions_cancelled_by", "prescriptions", type_="foreignkey"
        )
    op.drop_column("prescriptions", "cancelled_by_user_id")
    op.drop_column("prescriptions", "cancelled_at")
    op.drop_column("prescriptions", "cancellation_reason")
    op.drop_column("prescriptions", "amended_at")
    op.drop_column("prescriptions", "amendment_reason")
    op.drop_column("prescriptions", "clinician_notes_encrypted")
    op.drop_column("prescriptions", "expires_at")
    op.drop_column("prescriptions", "version_number")
    op.drop_column("prescriptions", "status")

    if is_pg:
        sa.Enum(name="prescription_status_enum").drop(bind, checkfirst=True)
