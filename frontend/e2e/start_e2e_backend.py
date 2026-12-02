"""Start FastAPI backend with an isolated, deterministically seeded E2E database."""

import asyncio
import base64
import os
import secrets
import sys
import tempfile
from datetime import UTC, datetime, timedelta
from pathlib import Path

ROOT_DIR = Path(__file__).resolve().parents[2]
BACKEND_DIR = ROOT_DIR / "backend"
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))
os.environ["PYTHONPATH"] = str(BACKEND_DIR)

E2E_PASSWORD = "E2eTestPass#2026!"


def _configure_e2e_env() -> None:
    os.environ.setdefault("SCHCMS_APP_ENV", "development")
    os.environ.setdefault("SCHCMS_DEBUG", "false")
    os.environ.setdefault("SCHCMS_COOKIE_SECURE", "false")
    os.environ.setdefault("SCHCMS_AI_PROVIDER", "mock")
    os.environ.setdefault("SCHCMS_FRONTEND_URL", "http://localhost:3000")
    os.environ.setdefault(
        "SCHCMS_CORS_ORIGINS", '["http://localhost:3000","http://127.0.0.1:3000"]'
    )
    os.environ.setdefault("SCHCMS_LOGIN_RATE_LIMIT_ATTEMPTS", "5")
    os.environ.setdefault("SCHCMS_LOGIN_RATE_LIMIT_WINDOW_SECONDS", "60")
    if not os.environ.get("SCHCMS_JWT_SECRET_KEY"):
        os.environ["SCHCMS_JWT_SECRET_KEY"] = secrets.token_urlsafe(48)
    if not os.environ.get("SCHCMS_FIELD_ENCRYPTION_KEY"):
        os.environ["SCHCMS_FIELD_ENCRYPTION_KEY"] = base64.urlsafe_b64encode(
            secrets.token_bytes(32)
        ).decode("ascii")
    if not os.environ.get("SCHCMS_DATABASE_URL"):
        tmp_dir = Path(tempfile.mkdtemp(prefix="schcms_e2e_"))
        db_file = tmp_dir / "e2e.db"
        os.environ["SCHCMS_DATABASE_URL"] = f"sqlite+aiosqlite:///{db_file.as_posix()}"


async def _seed_e2e_data() -> None:
    from app.db.session import dispose_engine

    try:
        await _seed_e2e_data_inner()
    finally:
        await dispose_engine()


async def _seed_e2e_data_inner() -> None:
    from sqlalchemy import select

    from app.core.security import encrypt_field, hash_password
    from app.db.session import AsyncSessionLocal
    from app.models.medical_record import MedicalRecord
    from app.models.operations import (
        CampDoctorAssignment,
        CampLifecycleState,
        CampLocation,
        CampRegistration,
        CampStatus,
        CampVolunteerAssignment,
        HealthCamp,
        RegistrationStatus,
    )
    from app.models.user import (
        AccountStatus,
        ApprovalStatus,
        DoctorProfile,
        OrganizerProfile,
        PatientProfile,
        User,
        UserRole,
        VolunteerProfile,
    )

    now = datetime.now(UTC)
    pw_hash = hash_password(E2E_PASSWORD)

    async with AsyncSessionLocal() as db:
        existing = (
            await db.execute(select(User).where(User.email == "admin@e2e.pulsecamp.dev"))
        ).scalar_one_or_none()
        if existing is not None:
            return

        admin = User(
            email="admin@e2e.pulsecamp.dev",
            password_hash=pw_hash,
            full_name="E2E Admin",
            role=UserRole.ADMIN,
            account_status=AccountStatus.ACTIVE,
            is_email_verified=True,
            privacy_consent_at=now,
        )
        organizer = User(
            email="organizer@e2e.pulsecamp.dev",
            password_hash=pw_hash,
            full_name="E2E Organizer",
            role=UserRole.ORGANIZER,
            account_status=AccountStatus.ACTIVE,
            is_email_verified=True,
            privacy_consent_at=now,
        )
        doctor = User(
            email="doctor@e2e.pulsecamp.dev",
            password_hash=pw_hash,
            full_name="Dr. E2E Verified",
            role=UserRole.DOCTOR,
            account_status=AccountStatus.ACTIVE,
            is_email_verified=True,
            privacy_consent_at=now,
        )
        pending_doctor = User(
            email="pending.doctor@e2e.pulsecamp.dev",
            password_hash=pw_hash,
            full_name="Dr. E2E Pending",
            role=UserRole.DOCTOR,
            account_status=AccountStatus.PENDING_APPROVAL,
            is_email_verified=True,
            privacy_consent_at=now,
        )
        volunteer = User(
            email="volunteer@e2e.pulsecamp.dev",
            password_hash=pw_hash,
            full_name="E2E Volunteer",
            role=UserRole.VOLUNTEER,
            account_status=AccountStatus.ACTIVE,
            is_email_verified=True,
            privacy_consent_at=now,
        )
        patient_a = User(
            email="patient.a@e2e.pulsecamp.dev",
            password_hash=pw_hash,
            full_name="E2E Patient A",
            role=UserRole.PATIENT,
            account_status=AccountStatus.ACTIVE,
            is_email_verified=True,
            privacy_consent_at=now,
        )
        patient_b = User(
            email="patient.b@e2e.pulsecamp.dev",
            password_hash=pw_hash,
            full_name="E2E Patient B",
            role=UserRole.PATIENT,
            account_status=AccountStatus.ACTIVE,
            is_email_verified=True,
            privacy_consent_at=now,
        )
        rate_limit_user = User(
            email="ratelimit@e2e.pulsecamp.dev",
            password_hash=pw_hash,
            full_name="E2E RateLimit User",
            role=UserRole.PATIENT,
            account_status=AccountStatus.ACTIVE,
            is_email_verified=True,
            privacy_consent_at=now,
        )
        db.add_all(
            [
                admin,
                organizer,
                doctor,
                pending_doctor,
                volunteer,
                patient_a,
                patient_b,
                rate_limit_user,
            ]
        )
        await db.flush()

        db.add_all(
            [
                OrganizerProfile(
                    user_id=organizer.id,
                    organization_name="E2E Civic Wellness",
                    organization_type="NGO",
                    approval_status=ApprovalStatus.APPROVED,
                ),
                DoctorProfile(
                    user_id=doctor.id,
                    license_number="E2E-DOC-1001",
                    qualifications="MBBS, MD",
                    specialization="General Medicine",
                    verification_status=ApprovalStatus.APPROVED,
                    years_experience=7,
                ),
                DoctorProfile(
                    user_id=pending_doctor.id,
                    license_number="E2E-DOC-PEND",
                    qualifications="MBBS",
                    specialization="Pediatrics",
                    verification_status=ApprovalStatus.PENDING,
                    years_experience=3,
                ),
                VolunteerProfile(
                    user_id=volunteer.id,
                    experience_summary="Gate check-in and triage",
                    availability="Weekends",
                ),
                PatientProfile(
                    user_id=patient_a.id,
                    patient_code="E2E-PAT-A",
                    city="Metroville",
                ),
                PatientProfile(
                    user_id=patient_b.id,
                    patient_code="E2E-PAT-B",
                    city="Metroville",
                ),
                PatientProfile(
                    user_id=rate_limit_user.id,
                    patient_code="E2E-PAT-RL",
                    city="Metroville",
                ),
            ]
        )

        loc = CampLocation(
            name="[E2E] Civic Health Hall",
            address_line="10 Test Plaza",
            city="Metroville",
            state="Demo",
            postal_code="10001",
            max_stations=6,
        )
        db.add(loc)
        await db.flush()

        open_camp = HealthCamp(
            organizer_id=organizer.id,
            location_id=loc.id,
            title="[E2E] Wellness Screening Camp",
            description="Automated E2E screening camp.",
            specialties=["General Checkup", "Blood Pressure"],
            start_datetime=now + timedelta(days=1),
            end_datetime=now + timedelta(days=1, hours=6),
            max_capacity=25,
            status=CampStatus.UPCOMING,
            lifecycle_state=CampLifecycleState.REGISTRATION_OPEN,
        )
        full_camp = HealthCamp(
            organizer_id=organizer.id,
            location_id=loc.id,
            title="[E2E] Full Capacity Camp",
            description="Single-seat camp already at full capacity.",
            specialties=["General Checkup"],
            start_datetime=now + timedelta(days=2),
            end_datetime=now + timedelta(days=2, hours=4),
            max_capacity=1,
            status=CampStatus.UPCOMING,
            lifecycle_state=CampLifecycleState.REGISTRATION_OPEN,
        )
        db.add_all([open_camp, full_camp])
        await db.flush()

        db.add_all(
            [
                CampDoctorAssignment(camp_id=open_camp.id, doctor_user_id=doctor.id),
                CampVolunteerAssignment(
                    camp_id=open_camp.id,
                    volunteer_user_id=volunteer.id,
                    station_role="QR Check-In Desk",
                    reporting_time=open_camp.start_datetime - timedelta(minutes=30),
                ),
                CampRegistration(
                    camp_id=full_camp.id,
                    patient_user_id=patient_b.id,
                    registration_code="E2E-FULL-001",
                    status=RegistrationStatus.REGISTERED,
                ),
                MedicalRecord(
                    patient_user_id=patient_b.id,
                    assigned_doctor_id=doctor.id,
                    camp_id=full_camp.id,
                    record_reference="REC-E2EB01",
                    record_type="CONSULTATION_NOTE",
                    title="Patient B Private Record",
                    encrypted_summary=encrypt_field("Confidential Patient B summary"),
                    observations_encrypted=encrypt_field("Confidential Patient B notes"),
                    diagnosis_encrypted=encrypt_field("Confidential Patient B diagnosis"),
                ),
            ]
        )
        await db.commit()


def main() -> None:
    _configure_e2e_env()
    os.chdir(BACKEND_DIR)

    from alembic import command
    from alembic.config import Config

    cfg = Config(str(BACKEND_DIR / "alembic.ini"))
    cfg.set_main_option("script_location", str(BACKEND_DIR / "alembic"))
    command.upgrade(cfg, "head")

    asyncio.run(_seed_e2e_data())

    import uvicorn

    uvicorn.run("app.main:app", host="127.0.0.1", port=8000, log_level="warning")


if __name__ == "__main__":
    main()
