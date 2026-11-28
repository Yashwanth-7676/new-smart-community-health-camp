"""SQLAlchemy models for Step 19 Advanced Analytics, Custom Reports & Schedules."""

import enum
from datetime import UTC, datetime
from uuid import UUID

from sqlalchemy import Boolean, DateTime, Enum, ForeignKey, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base, TimestampMixin, UUIDPrimaryKeyMixin


class AnalyticsReportType(enum.StrEnum):
    """Supported privacy-preserving operational report categories."""

    OVERVIEW = "OVERVIEW"
    HEALTH_CAMPS = "HEALTH_CAMPS"
    PATIENTS = "PATIENTS"
    APPOINTMENTS = "APPOINTMENTS"
    DOCTORS = "DOCTORS"
    VOLUNTEERS = "VOLUNTEERS"
    ORGANIZERS = "ORGANIZERS"
    CONSULTATIONS = "CONSULTATIONS"
    PRESCRIPTIONS = "PRESCRIPTIONS"
    ATTENDANCE = "ATTENDANCE"


class AnalyticsReportFormat(enum.StrEnum):
    """Supported generated export file formats."""

    CSV = "CSV"
    XLSX = "XLSX"
    PDF = "PDF"
    JSON = "JSON"


class AnalyticsReportStatus(enum.StrEnum):
    """Lifecycle status of an exported report artifact."""

    PENDING = "PENDING"
    GENERATED = "GENERATED"
    FAILED = "FAILED"


class ReportScheduleCadence(enum.StrEnum):
    """Supported recurring report generation cadences."""

    DAILY = "DAILY"
    WEEKLY = "WEEKLY"
    MONTHLY = "MONTHLY"


class AnalyticsReport(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Generated or failed operational report stored privately outside public web roots."""

    __tablename__ = "analytics_reports"

    report_reference: Mapped[str] = mapped_column(
        String(32), unique=True, index=True, nullable=False
    )
    owner_user_id: Mapped[UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    owner_role: Mapped[str] = mapped_column(String(24), nullable=False)
    organization_id: Mapped[UUID | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"),
        index=True,
        nullable=True,
    )
    title: Mapped[str] = mapped_column(String(160), nullable=False)
    report_type: Mapped[AnalyticsReportType] = mapped_column(
        Enum(AnalyticsReportType, name="analytics_report_type_enum"),
        nullable=False,
    )
    output_format: Mapped[AnalyticsReportFormat] = mapped_column(
        Enum(AnalyticsReportFormat, name="analytics_report_format_enum"),
        nullable=False,
    )
    filters_json: Mapped[str] = mapped_column(Text, default="{}", nullable=False)
    selected_metrics_json: Mapped[str] = mapped_column(Text, default="[]", nullable=False)
    group_by: Mapped[str] = mapped_column(String(40), default="none", nullable=False)
    sort_by: Mapped[str] = mapped_column(String(40), default="date", nullable=False)
    sort_dir: Mapped[str] = mapped_column(String(8), default="desc", nullable=False)
    status: Mapped[AnalyticsReportStatus] = mapped_column(
        Enum(AnalyticsReportStatus, name="analytics_report_status_enum"),
        default=AnalyticsReportStatus.PENDING,
        nullable=False,
    )
    row_count: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    file_size_bytes: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    storage_key: Mapped[str | None] = mapped_column(String(255), nullable=True)
    sha256_checksum: Mapped[str | None] = mapped_column(String(64), nullable=True)
    error_detail: Mapped[str | None] = mapped_column(String(255), nullable=True)
    generated_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )


class ScheduledReportConfig(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Persisted recurring operational report configuration (Admin/Organizer scoped)."""

    __tablename__ = "scheduled_report_configs"

    owner_user_id: Mapped[UUID] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    owner_role: Mapped[str] = mapped_column(String(24), nullable=False)
    organization_id: Mapped[UUID | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"),
        index=True,
        nullable=True,
    )
    title: Mapped[str] = mapped_column(String(160), nullable=False)
    report_type: Mapped[AnalyticsReportType] = mapped_column(
        Enum(AnalyticsReportType, name="analytics_report_type_enum"),
        nullable=False,
    )
    cadence: Mapped[ReportScheduleCadence] = mapped_column(
        Enum(ReportScheduleCadence, name="report_schedule_cadence_enum"),
        nullable=False,
    )
    output_format: Mapped[AnalyticsReportFormat] = mapped_column(
        Enum(AnalyticsReportFormat, name="analytics_report_format_enum"),
        default=AnalyticsReportFormat.PDF,
        nullable=False,
    )
    filters_json: Mapped[str] = mapped_column(Text, default="{}", nullable=False)
    is_active: Mapped[bool] = mapped_column(Boolean, default=True, nullable=False)
    next_run_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(UTC),
        index=True,
        nullable=False,
    )
    last_run_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    last_status: Mapped[str | None] = mapped_column(String(32), nullable=True)
    last_error: Mapped[str | None] = mapped_column(String(255), nullable=True)


class ScheduledReportRun(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Idempotent execution ledger preventing duplicate scheduled report exports."""

    __tablename__ = "scheduled_report_runs"

    schedule_id: Mapped[UUID] = mapped_column(
        ForeignKey("scheduled_report_configs.id", ondelete="CASCADE"),
        index=True,
        nullable=False,
    )
    run_window_key: Mapped[str] = mapped_column(
        String(96), unique=True, index=True, nullable=False
    )
    report_id: Mapped[UUID | None] = mapped_column(
        ForeignKey("analytics_reports.id", ondelete="SET NULL"),
        nullable=True,
    )
    status: Mapped[str] = mapped_column(String(24), nullable=False)
    error_detail: Mapped[str | None] = mapped_column(String(255), nullable=True)
    executed_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        default=lambda: datetime.now(UTC),
        nullable=False,
    )
