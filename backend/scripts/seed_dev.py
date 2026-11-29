"""Seed fictional local dev accounts (1 per role) and 1 sample camp.

Refuses to run when SCHCMS_APP_ENV is "staging" or "production".
Prints randomly generated passwords once to stdout.
"""

import argparse
import asyncio
import secrets
from datetime import UTC, datetime, timedelta

from sqlalchemy import select

from app.core.config import get_settings
from app.core.security import hash_password
from app.db.session import AsyncSessionLocal
from app.models.operations import (
    Appointment,
    AppointmentStatus,
    AttendanceStatus,
    CampDoctorAssignment,
    CampLocation,
    CampRegistration,
    CampStatus,
    CampVolunteerAssignment,
    HealthCamp,
    RegistrationStatus,
    VolunteerTask,
    VolunteerTaskPriority,
    VolunteerTaskStatus,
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
from app.schemas.auth import validate_strong_password

DEV_ACCOUNTS: list[tuple[UserRole, str, str]] = [
    (UserRole.ADMIN, "dev.admin@pulsecamp.dev", "[DEV] Jordan Mercer (Admin)"),
    (UserRole.DOCTOR, "dev.doctor@pulsecamp.dev", "[DEV] Dr. Asha Rao (Doctor)"),
    (
        UserRole.ORGANIZER,
        "dev.organizer@pulsecamp.dev",
        "[DEV] Samira Kulkarni (Organizer)",
    ),
    (UserRole.VOLUNTEER, "dev.volunteer@pulsecamp.dev", "[DEV] Kiran Patel (Volunteer)"),
    (UserRole.PATIENT, "dev.patient@pulsecamp.dev", "[DEV] Maya Lin (Patient)"),
]


def _generate_dev_password() -> str:
    """Generate a random strong dev password meeting API validation rules."""
    candidate = f"Dev!{secrets.randbelow(90) + 10}{secrets.token_urlsafe(8)}"
    validate_strong_password(candidate)
    return candidate


def _assert_safe_environment() -> None:
    """Abort if running under staging or production settings."""
    env = get_settings().app_env.lower()
    if env in ("staging", "production"):
        raise SystemExit(
            f"REFUSING to run seed_dev.py when SCHCMS_APP_ENV={env!r}. "
            "This script is strictly for local development/testing."
        )


async def _ensure_role_profile(db, user: User) -> None:
    """Ensure the expected role profile exists and is verified/approved for dev login."""
    if user.role == UserRole.DOCTOR:
        prof = (
            await db.execute(select(DoctorProfile).where(DoctorProfile.user_id == user.id))
        ).scalar_one_or_none()
        if prof is None:
            db.add(
                DoctorProfile(
                    user_id=user.id,
                    license_number="DEV-MED-1001",
                    qualifications="MBBS, MD (Community Medicine)",
                    specialization="Primary Care & Preventive Health",
                    verification_status=ApprovalStatus.APPROVED,
                    years_experience=8,
                )
            )
        else:
            prof.verification_status = ApprovalStatus.APPROVED

    elif user.role == UserRole.ORGANIZER:
        prof = (
            await db.execute(
                select(OrganizerProfile).where(OrganizerProfile.user_id == user.id)
            )
        ).scalar_one_or_none()
        if prof is None:
            db.add(
                OrganizerProfile(
                    user_id=user.id,
                    organization_name="[DEV] Civic Wellness Collective",
                    organization_type="Community NGO",
                    approval_status=ApprovalStatus.APPROVED,
                )
            )
        else:
            prof.approval_status = ApprovalStatus.APPROVED

    elif user.role == UserRole.VOLUNTEER:
        prof = (
            await db.execute(
                select(VolunteerProfile).where(VolunteerProfile.user_id == user.id)
            )
        ).scalar_one_or_none()
        if prof is None:
            db.add(
                VolunteerProfile(
                    user_id=user.id,
                    experience_summary="QR reception and patient queue coordination",
                    availability="Weekends & Camp Days",
                )
            )

    elif user.role == UserRole.PATIENT:
        prof = (
            await db.execute(
                select(PatientProfile).where(PatientProfile.user_id == user.id)
            )
        ).scalar_one_or_none()
        if prof is None:
            db.add(
                PatientProfile(
                    user_id=user.id,
                    patient_code="DEV-PAT-001",
                    city="Metroville",
                )
            )


async def seed_dev(*, reset_passwords: bool = False) -> None:
    """Create 5 dev accounts (1 per role) and 1 sample health camp if missing."""
    _assert_safe_environment()
    now = datetime.now(UTC)
    printed_creds: list[tuple[str, str, str | None]] = []

    async with AsyncSessionLocal() as db:
        users_by_role: dict[UserRole, User] = {}

        for role, email, full_name in DEV_ACCOUNTS:
            existing = (
                await db.execute(select(User).where(User.email == email))
            ).scalar_one_or_none()
            if existing is None:
                pw = _generate_dev_password()
                user = User(
                    email=email,
                    password_hash=hash_password(pw),
                    full_name=full_name,
                    role=role,
                    account_status=AccountStatus.ACTIVE,
                    is_email_verified=True,
                    privacy_consent_at=now,
                )
                db.add(user)
                await db.flush()
                users_by_role[role] = user
                printed_creds.append((role.value, email, pw))
            else:
                if reset_passwords:
                    pw = _generate_dev_password()
                    existing.password_hash = hash_password(pw)
                    existing.account_status = AccountStatus.ACTIVE
                    existing.is_email_verified = True
                    existing.failed_login_attempts = 0
                    existing.locked_until = None
                    printed_creds.append((role.value, email, pw))
                else:
                    printed_creds.append((role.value, email, None))
                users_by_role[role] = existing

            await _ensure_role_profile(db, users_by_role[role])

        await db.flush()

        # Ensure 1 sample camp exists for the seeded organizer
        org_user = users_by_role[UserRole.ORGANIZER]
        doc_user = users_by_role[UserRole.DOCTOR]
        vol_user = users_by_role[UserRole.VOLUNTEER]
        pat_user = users_by_role[UserRole.PATIENT]

        existing_camp = (
            await db.execute(
                select(HealthCamp).where(
                    HealthCamp.title == "[DEV] Community Preventive Screening Camp"
                )
            )
        ).scalar_one_or_none()

        if existing_camp is None:
            loc = (
                await db.execute(
                    select(CampLocation).where(
                        CampLocation.name == "[DEV] Central Community Center"
                    )
                )
            ).scalar_one_or_none()
            if loc is None:
                loc = CampLocation(
                    name="[DEV] Central Community Center",
                    address_line="100 Civic Plaza",
                    city="Metroville",
                    state="Demo Region",
                    postal_code="10001",
                    max_stations=6,
                )
                db.add(loc)
                await db.flush()

            camp = HealthCamp(
                organizer_id=org_user.id,
                location_id=loc.id,
                title="[DEV] Community Preventive Screening Camp",
                description="Fictional local development camp for multi-role login verification.",
                specialties=["General Checkup", "Blood Pressure", "Preventive Care"],
                start_datetime=now + timedelta(days=2),
                end_datetime=now + timedelta(days=2, hours=6),
                max_capacity=80,
                status=CampStatus.UPCOMING,
            )
            db.add(camp)
            await db.flush()

            db.add(CampDoctorAssignment(camp_id=camp.id, doctor_user_id=doc_user.id))
            vol_assign = CampVolunteerAssignment(
                camp_id=camp.id,
                volunteer_user_id=vol_user.id,
                station_role="QR Check-In Desk Lead",
                reporting_time=camp.start_datetime - timedelta(minutes=30),
                reporting_instructions="Report to the main foyer 30 minutes before camp opening.",
            )
            db.add(vol_assign)
            await db.flush()

            db.add(
                VolunteerTask(
                    camp_id=camp.id,
                    assignment_id=vol_assign.id,
                    volunteer_user_id=vol_user.id,
                    assigned_by_user_id=org_user.id,
                    title="Prepare QR Reception Desk",
                    description="Check arrival signage and verify patient queue badges.",
                    category="REGISTRATION",
                    priority=VolunteerTaskPriority.HIGH,
                    status=VolunteerTaskStatus.PENDING,
                    due_at=camp.start_datetime,
                )
            )
            db.add(
                CampRegistration(
                    camp_id=camp.id,
                    patient_user_id=pat_user.id,
                    registration_code="DEV-REG-001",
                    status=RegistrationStatus.REGISTERED,
                )
            )
            db.add(
                Appointment(
                    camp_id=camp.id,
                    patient_user_id=pat_user.id,
                    doctor_user_id=doc_user.id,
                    slot_start=now + timedelta(days=2, hours=1),
                    slot_end=now + timedelta(days=2, hours=1, minutes=20),
                    status=AppointmentStatus.UPCOMING,
                    attendance_status=AttendanceStatus.REGISTERED,
                    reason="Routine wellness screening",
                )
            )

        await db.commit()

    print("\n=== PulseCamp Local Dev Seed Summary ===")
    print("Fictional sample camp: [DEV] Community Preventive Screening Camp")
    for role_name, email, pw in printed_creds:
        if pw is not None:
            print(f"  [{role_name:<9}] {email}  |  password: {pw}")
        else:
            print(
                f"  [{role_name:<9}] {email}  |  "
                "(already exists; pass --reset-passwords to rotate)"
            )
    print("NOTE: Save these one-time local dev credentials; they are not stored in plaintext.\n")


def main() -> None:
    parser = argparse.ArgumentParser(
        description="Seed local PulseCamp development accounts (refuses staging/production)."
    )
    parser.add_argument(
        "--reset-passwords",
        action="store_true",
        help="Rotate passwords on already-seeded dev accounts and print new ones.",
    )
    args = parser.parse_args()
    asyncio.run(seed_dev(reset_passwords=args.reset_passwords))


if __name__ == "__main__":
    main()
