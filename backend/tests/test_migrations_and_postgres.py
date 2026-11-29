"""Alembic migration drift tests & PostgreSQL row-lock/uniqueness concurrency race tests."""

import asyncio
import os
from contextlib import asynccontextmanager
from datetime import UTC, datetime, time, timedelta
from pathlib import Path
from uuid import UUID

import pytest
from alembic.autogenerate import compare_metadata
from alembic.config import Config
from alembic.migration import MigrationContext
from httpx import AsyncClient
from sqlalchemy import create_engine, select
from sqlalchemy.ext.asyncio import AsyncEngine, AsyncSession, create_async_engine

from alembic import command
from app.core.config import get_settings
from app.core.security import hash_password
from app.db.base import Base
from app.models.operations import (
    Appointment,
    CampDoctorAssignment,
    CampLifecycleState,
    CampLocation,
    CampRegistration,
    CampStatus,
    DoctorWeeklyAvailability,
    HealthCamp,
)
from app.models.user import (
    AccountStatus,
    ApprovalStatus,
    DoctorProfile,
    OrganizerProfile,
    User,
    UserRole,
)
from app.services import patient_service, scheduling_service
from app.services.email_service import EmailService

BACKEND_DIR = Path(__file__).resolve().parents[1]
ALEMBIC_INI = BACKEND_DIR / "alembic.ini"
ALEMBIC_DIR = BACKEND_DIR / "alembic"

# Explicit step-19 performance indexes added directly in 0014_analytics_reporting_schema
ALLOWED_MIGRATION_INDEXES = {
    "ix_camp_registrations_registered_at",
    "ix_consultations_consulted_at",
    "ix_prescriptions_issued_at",
}

DEFAULT_PASS = "PgRacePass#2026"


@asynccontextmanager
async def _noop_async_lock(*_args, **_kwargs):
    """Bypass in-memory asyncio.Lock so DB-level row/constraint locks carry concurrency."""
    yield


def _make_counted_noop_lock(calls: list[int]):
    @asynccontextmanager
    async def _counted(*_args, **_kwargs):
        calls.append(1)
        yield

    return _counted


async def _register_verified_patient(
    client: AsyncClient,
    mailer: EmailService,
    email: str,
    full_name: str,
) -> str:
    reg = await client.post(
        "/api/auth/register",
        json={
            "email": email,
            "password": DEFAULT_PASS,
            "confirm_password": DEFAULT_PASS,
            "phone": "+15550107777",
            "privacy_consent": True,
            "full_name": full_name,
            "role": "PATIENT",
        },
    )
    assert reg.status_code == 201, reg.text
    tok = mailer.outbox[-1].token_preview
    assert tok
    ver = await client.post("/api/auth/verify-email", json={"token": tok})
    assert ver.status_code == 200, ver.text

    login = await client.post("/api/auth/login", json={"email": email, "password": DEFAULT_PASS})
    assert login.status_code == 200, login.text
    return login.json()["access_token"]


def _run_upgrade_head_isolated(db_url: str) -> None:
    prev_db = os.environ.get("SCHCMS_DATABASE_URL")
    os.environ["SCHCMS_DATABASE_URL"] = db_url
    get_settings.cache_clear()
    try:
        cfg = Config(str(ALEMBIC_INI))
        cfg.set_main_option("script_location", str(ALEMBIC_DIR))
        command.upgrade(cfg, "head")
    finally:
        if prev_db is None:
            os.environ.pop("SCHCMS_DATABASE_URL", None)
        else:
            os.environ["SCHCMS_DATABASE_URL"] = prev_db
        get_settings.cache_clear()


async def test_alembic_upgrade_head_empty_db_no_drift(
    test_engine: AsyncEngine,
    tmp_path: Path,
) -> None:
    """Verify `alembic upgrade head` builds schema from an empty DB with zero model drift."""
    dialect = test_engine.dialect.name
    if dialect == "postgresql":
        async with test_engine.connect() as conn:
            diffs = await conn.run_sync(
                lambda sync_conn: compare_metadata(
                    MigrationContext.configure(
                        sync_conn,
                        opts={"compare_type": True, "compare_server_default": True},
                    ),
                    Base.metadata,
                )
            )
    else:
        empty_db = tmp_path / "empty_alembic_check.db"
        db_url = f"sqlite+aiosqlite:///{empty_db.as_posix()}"
        await asyncio.to_thread(_run_upgrade_head_isolated, db_url)

        sync_engine = create_engine(f"sqlite:///{empty_db.as_posix()}")
        with sync_engine.connect() as sync_conn:
            diffs = compare_metadata(
                MigrationContext.configure(
                    sync_conn,
                    opts={"compare_type": True, "compare_server_default": True},
                ),
                Base.metadata,
            )
        sync_engine.dispose()

        # Verify async engine can open cleanly too
        check_async = create_async_engine(db_url)
        await check_async.dispose()

    real_drift: list[object] = []
    for diff in diffs:
        if isinstance(diff, list):
            kept_ops = []
            for item in diff:
                if item[0] == "modify_type" and dialect == "sqlite":
                    continue
                if item[0] == "modify_default":
                    # Ignore only DB-side backfill defaults when ORM supplies a Python default
                    # and the ORM itself does not declare a conflicting server_default.
                    _, _, tbl_name, col_name, _, db_default, orm_server_default = item
                    orm_col = Base.metadata.tables[tbl_name].c[col_name]
                    if (
                        db_default is not None
                        and orm_server_default is None
                        and orm_col.default is not None
                    ):
                        continue
                kept_ops.append(item)
            if not kept_ops:
                continue
            real_drift.append(kept_ops)
            continue
        if isinstance(diff, tuple):
            kind = diff[0]
            # SQLite reflects UNIQUE column constraints identically vs unique indexes
            if kind in ("remove_constraint", "add_index") and dialect == "sqlite":
                continue
            if kind == "remove_index" and diff[1].name in ALLOWED_MIGRATION_INDEXES:
                continue
            if kind == "add_constraint" and dialect == "postgresql":
                # Allow functional unique index vs constraint naming parity on PG if identical
                pass
        real_drift.append(diff)

    assert real_drift == [], f"Unexpected Alembic vs ORM schema drift detected: {real_drift}"


async def test_concurrent_camp_capacity_row_locking_race(
    client: AsyncClient,
    db_session: AsyncSession,
    test_engine: AsyncEngine,
    test_mailer: EmailService,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Concurrent patient registrations against capacity=2 admit strictly 2 patients.

    When running against PostgreSQL, bypasses the in-process Python lock so PostgreSQL's
    `SELECT ... FOR UPDATE OF health_camps` row-level locking is directly exercised.
    """
    is_pg = test_engine.dialect.name == "postgresql"
    bypass_calls: list[int] = []
    if is_pg:
        monkeypatch.setattr(
            patient_service,
            "get_camp_registration_lock",
            _make_counted_noop_lock(bypass_calls),
        )

    org = User(
        email="pg.org@example.com",
        password_hash=hash_password(DEFAULT_PASS),
        full_name="PG Race Organizer",
        role=UserRole.ORGANIZER,
        account_status=AccountStatus.ACTIVE,
        is_email_verified=True,
        privacy_consent_at=datetime.now(UTC),
    )
    db_session.add(org)
    await db_session.flush()
    db_session.add(
        OrganizerProfile(
            user_id=org.id,
            organization_name="Race Test NGO",
            organization_type="NGO",
            approval_status=ApprovalStatus.APPROVED,
        )
    )
    loc = CampLocation(
        name="PG Race Civic Hall",
        address_line="10 Lock St",
        city="RaceCity",
        max_stations=4,
    )
    db_session.add(loc)
    await db_session.flush()

    now = datetime.now(UTC)
    camp = HealthCamp(
        organizer_id=org.id,
        location_id=loc.id,
        title="PG Capacity Race Camp",
        description="Concurrency test camp.",
        specialties=["General Medicine"],
        start_datetime=now + timedelta(days=2),
        end_datetime=now + timedelta(days=2, hours=5),
        max_capacity=2,
        status=CampStatus.UPCOMING,
        lifecycle_state=CampLifecycleState.REGISTRATION_OPEN,
    )
    db_session.add(camp)
    await db_session.commit()

    tokens = [
        await _register_verified_patient(
            client, test_mailer, f"cap.race.{idx}@example.com", f"Cap Patient {idx}"
        )
        for idx in range(4)
    ]

    responses = await asyncio.gather(
        *[
            client.post(
                f"/api/patient/camps/{camp.id}/register",
                headers={"Authorization": f"Bearer {tok}"},
                json={"notes": f"Concurrent {idx}"},
            )
            for idx, tok in enumerate(tokens)
        ]
    )

    statuses = sorted(r.status_code for r in responses)
    assert statuses == [201, 201, 409, 409], [(r.status_code, r.text) for r in responses]
    if is_pg:
        assert len(bypass_calls) == 4

    regs = (
        await db_session.execute(
            select(CampRegistration).where(CampRegistration.camp_id == UUID(str(camp.id)))
        )
    ).scalars().all()
    assert len(regs) == 2


async def test_concurrent_slot_booking_db_uniqueness_race(
    client: AsyncClient,
    db_session: AsyncSession,
    test_engine: AsyncEngine,
    test_mailer: EmailService,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Concurrent bookings for the same exclusive slot admit strictly 1 patient.

    When running against PostgreSQL, bypasses the in-process Python lock so PostgreSQL's
    `UNIQUE(active_slot_key)` constraint and `IntegrityError -> 409` path are exercised.
    """
    is_pg = test_engine.dialect.name == "postgresql"
    bypass_calls: list[int] = []
    if is_pg:
        monkeypatch.setattr(
            scheduling_service,
            "_get_slot_lock",
            _make_counted_noop_lock(bypass_calls),
        )

    org = User(
        email="pg.slot.org@example.com",
        password_hash=hash_password(DEFAULT_PASS),
        full_name="Slot Race Organizer",
        role=UserRole.ORGANIZER,
        account_status=AccountStatus.ACTIVE,
        is_email_verified=True,
        privacy_consent_at=datetime.now(UTC),
    )
    doc = User(
        email="pg.slot.doc@example.com",
        password_hash=hash_password(DEFAULT_PASS),
        full_name="Dr. Slot Race",
        role=UserRole.DOCTOR,
        account_status=AccountStatus.ACTIVE,
        is_email_verified=True,
        privacy_consent_at=datetime.now(UTC),
    )
    db_session.add_all([org, doc])
    await db_session.flush()

    db_session.add_all(
        [
            OrganizerProfile(
                user_id=org.id,
                organization_name="Slot Race Clinic",
                organization_type="NGO",
                approval_status=ApprovalStatus.APPROVED,
            ),
            DoctorProfile(
                user_id=doc.id,
                license_number="PG-RACE-LIC-1",
                qualifications="MBBS",
                specialization="General Medicine",
                verification_status=ApprovalStatus.APPROVED,
            ),
        ]
    )
    loc = CampLocation(
        name="Slot Race Hall",
        address_line="20 Mutex Ave",
        city="RaceCity",
        max_stations=4,
    )
    db_session.add(loc)
    await db_session.flush()

    target_day = (datetime.now(UTC) + timedelta(days=3)).date()
    camp_start = datetime.combine(target_day, time(8, 0), tzinfo=UTC)
    camp_end = datetime.combine(target_day, time(16, 0), tzinfo=UTC)

    camp = HealthCamp(
        organizer_id=org.id,
        location_id=loc.id,
        title="PG Slot Race Camp",
        description="Exclusive slot race test.",
        specialties=["General Medicine"],
        start_datetime=camp_start,
        end_datetime=camp_end,
        max_capacity=30,
        status=CampStatus.UPCOMING,
        lifecycle_state=CampLifecycleState.REGISTRATION_OPEN,
    )
    db_session.add(camp)
    await db_session.flush()

    db_session.add(CampDoctorAssignment(camp_id=camp.id, doctor_user_id=doc.id))
    db_session.add(
        DoctorWeeklyAvailability(
            doctor_user_id=doc.id,
            camp_id=camp.id,
            day_of_week=target_day.weekday(),
            start_time="09:00",
            end_time="12:00",
            slot_duration_minutes=30,
            is_active=True,
        )
    )
    await db_session.commit()

    tokens = [
        await _register_verified_patient(
            client, test_mailer, f"slot.race.{idx}@example.com", f"Slot Patient {idx}"
        )
        for idx in range(3)
    ]

    slot_start = datetime.combine(target_day, time(9, 0), tzinfo=UTC).isoformat()
    responses = await asyncio.gather(
        *[
            client.post(
                "/api/appointments",
                headers={"Authorization": f"Bearer {tok}"},
                json={
                    "camp_id": str(camp.id),
                    "doctor_user_id": str(doc.id),
                    "slot_start": slot_start,
                    "reason": f"Concurrent slot booking {idx}",
                },
            )
            for idx, tok in enumerate(tokens)
        ]
    )

    statuses = sorted(r.status_code for r in responses)
    assert statuses == [201, 409, 409], [(r.status_code, r.text) for r in responses]
    if is_pg:
        assert len(bypass_calls) == 3

    appts = (
        await db_session.execute(
            select(Appointment).where(Appointment.camp_id == UUID(str(camp.id)))
        )
    ).scalars().all()
    assert len(appts) == 1
