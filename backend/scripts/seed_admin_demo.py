"""Optional CLI script to seed clearly labeled synthetic demo operations data."""

import asyncio
from datetime import UTC, datetime, timedelta

from sqlalchemy import select

from app.core.security import hash_password
from app.db.session import AsyncSessionLocal
from app.models.operations import (
    Appointment,
    AppointmentStatus,
    AttendanceStatus,
    CampDoctorAssignment,
    CampLocation,
    CampStatus,
    CampVolunteerAssignment,
    HealthCamp,
    NotificationCategory,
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
from app.services.notification_service import notify_admins

DEMO_PASS = "DemoPass#2026"


async def seed_demo() -> None:
    """Populate synthetic clearly labeled [DEMO] records for local UI inspection."""
    now = datetime.now(UTC)
    async with AsyncSessionLocal() as db:
        existing_loc = (await db.execute(select(CampLocation))).first()
        if existing_loc is not None:
            print("Demo operational data already exists; skipping.")
            return

        doc = User(
            email="demo.doctor@example.com",
            password_hash=hash_password(DEMO_PASS),
            full_name="[DEMO] Dr. Elena Vance",
            role=UserRole.DOCTOR,
            account_status=AccountStatus.ACTIVE,
            is_email_verified=True,
            privacy_consent_at=now,
        )
        pending_doc = User(
            email="demo.pending.doc@example.com",
            password_hash=hash_password(DEMO_PASS),
            full_name="[DEMO] Dr. Marcus Chen",
            role=UserRole.DOCTOR,
            account_status=AccountStatus.PENDING_APPROVAL,
            is_email_verified=True,
            privacy_consent_at=now,
        )
        org = User(
            email="demo.organizer@example.com",
            password_hash=hash_password(DEMO_PASS),
            full_name="[DEMO] Civic Care Org",
            role=UserRole.ORGANIZER,
            account_status=AccountStatus.ACTIVE,
            is_email_verified=True,
            privacy_consent_at=now,
        )
        pat = User(
            email="demo.patient@example.com",
            password_hash=hash_password(DEMO_PASS),
            full_name="[DEMO] Sample Patient",
            role=UserRole.PATIENT,
            account_status=AccountStatus.ACTIVE,
            is_email_verified=True,
            privacy_consent_at=now,
        )
        vol = User(
            email="demo.volunteer@example.com",
            password_hash=hash_password(DEMO_PASS),
            full_name="[DEMO] Sample Volunteer",
            role=UserRole.VOLUNTEER,
            account_status=AccountStatus.ACTIVE,
            is_email_verified=True,
            privacy_consent_at=now,
        )
        db.add_all([doc, pending_doc, org, pat, vol])
        await db.flush()

        db.add_all(
            [
                DoctorProfile(
                    user_id=doc.id,
                    license_number="DEMO-LIC-101",
                    qualifications="MBBS, MD",
                    specialization="Community Medicine",
                    verification_status=ApprovalStatus.APPROVED,
                ),
                DoctorProfile(
                    user_id=pending_doc.id,
                    license_number="DEMO-LIC-202",
                    qualifications="MBBS",
                    specialization="Pediatrics",
                    verification_status=ApprovalStatus.PENDING,
                ),
                OrganizerProfile(
                    user_id=org.id,
                    organization_name="[DEMO] Metro Health Outreach",
                    organization_type="NGO",
                    approval_status=ApprovalStatus.APPROVED,
                ),
                PatientProfile(
                    user_id=pat.id,
                    patient_code="DEMO-PAT-001",
                    city="North District",
                ),
                VolunteerProfile(
                    user_id=vol.id,
                    experience_summary="Registration desk & triage support",
                    availability="Weekends",
                ),
            ]
        )

        loc = CampLocation(
            name="[DEMO] North Civic Hall",
            address_line="100 Community Way",
            city="North District",
            state="Demo State",
            postal_code="10001",
            max_stations=6,
        )
        db.add(loc)
        await db.flush()

        camp1 = HealthCamp(
            organizer_id=org.id,
            location_id=loc.id,
            title="[DEMO] Preventive Wellness & BP Screening",
            description="Synthetic demo health camp for local dashboard verification.",
            specialties=["General Checkup", "Blood Pressure Screening"],
            start_datetime=now + timedelta(days=3),
            end_datetime=now + timedelta(days=3, hours=6),
            max_capacity=120,
            status=CampStatus.UPCOMING,
        )
        db.add(camp1)
        await db.flush()

        db.add(CampDoctorAssignment(camp_id=camp1.id, doctor_user_id=doc.id))
        vol_assign = CampVolunteerAssignment(
            camp_id=camp1.id,
            volunteer_user_id=vol.id,
            station_role="Registration & Patient Guidance",
            reporting_time=camp1.start_datetime - timedelta(minutes=30),
            reporting_instructions="Report to North Lobby Reception 30 minutes prior.",
        )
        db.add(vol_assign)
        await db.flush()
        db.add(
            VolunteerTask(
                camp_id=camp1.id,
                assignment_id=vol_assign.id,
                volunteer_user_id=vol.id,
                assigned_by_user_id=org.id,
                title="Prepare Check-In Signage & Registration Desk",
                description="Arrange patient queue barriers and verify consent tablets.",
                category="Patient Registration Assistance",
                priority=VolunteerTaskPriority.HIGH,
                status=VolunteerTaskStatus.PENDING,
                due_at=camp1.start_datetime,
            )
        )
        db.add(
            Appointment(
                camp_id=camp1.id,
                patient_user_id=pat.id,
                doctor_user_id=doc.id,
                slot_start=now + timedelta(days=3, hours=1),
                slot_end=now + timedelta(days=3, hours=1, minutes=20),
                status=AppointmentStatus.UPCOMING,
                attendance_status=AttendanceStatus.REGISTERED,
                reason="Routine wellness check",
            )
        )

        await notify_admins(
            db,
            category=NotificationCategory.SYSTEM,
            title="[DEMO] Synthetic Seed Loaded",
            body="Development demo records were seeded for Admin Dashboard verification.",
        )
        await db.commit()
        print("Seeded synthetic [DEMO] operational records.")


if __name__ == "__main__":
    asyncio.run(seed_demo())
