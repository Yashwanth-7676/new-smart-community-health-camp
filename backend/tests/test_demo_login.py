"""Tests for One-Click Demo Login, isolation, read-only enforcement, and RBAC."""

import asyncio
from datetime import UTC, datetime, timedelta

from httpx import AsyncClient
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings, get_settings
from app.core.security import encrypt_field, hash_password
from app.main import app
from app.models.medical_record import MedicalRecord
from app.models.operations import (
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
    PatientProfile,
    User,
    UserRole,
)

STRONG_PASS = "RealUserPass#2026"


def _enable_demo_mode(enabled: bool = True):
    base = get_settings()
    override = Settings(
        **{
            **base.model_dump(),
            "demo_mode_enabled": enabled,
        }
    )
    app.dependency_overrides[get_settings] = lambda: override
    return override


async def test_demo_login_four_roles_cookies_refresh_and_csrf(
    client: AsyncClient,
) -> None:
    """PATIENT, DOCTOR, ORGANIZER, and VOLUNTEER demo logins issue real JWT + cookies."""
    _enable_demo_mode(True)
    try:
        expected_paths = {
            "PATIENT": "/dashboard/patient",
            "DOCTOR": "/dashboard/doctor",
            "ORGANIZER": "/dashboard/organizer",
            "VOLUNTEER": "/dashboard/volunteer",
        }
        for role, dash in expected_paths.items():
            resp = await client.post("/api/auth/demo-login", json={"role": role})
            assert resp.status_code == 200, resp.text
            data = resp.json()
            assert data["access_token"]
            assert data["user"]["role"] == role
            assert data["user"]["is_demo"] is True
            assert data["user"]["dashboard_path"] == dash
            assert "schcms_refresh" in resp.cookies
            assert "schcms_csrf" in resp.cookies

            csrf = resp.cookies["schcms_csrf"]
            refreshed = await client.post(
                "/api/auth/refresh",
                headers={"X-CSRF-Token": csrf},
            )
            assert refreshed.status_code == 200, refreshed.text
            assert refreshed.json()["user"]["is_demo"] is True

            me = await client.get(
                "/api/auth/me",
                headers={"Authorization": f"Bearer {refreshed.json()['access_token']}"},
            )
            assert me.status_code == 200
            assert me.json()["is_demo"] is True

            logout = await client.post(
                "/api/auth/logout",
                headers={
                    "Authorization": f"Bearer {refreshed.json()['access_token']}",
                    "X-CSRF-Token": refreshed.cookies["schcms_csrf"],
                },
            )
            assert logout.status_code == 200
    finally:
        app.dependency_overrides.pop(get_settings, None)


async def test_demo_login_rejects_admin_unsupported_and_disabled_mode(
    client: AsyncClient,
) -> None:
    """ADMIN and unsupported roles are rejected; disabled demo mode blocks demo login."""
    _enable_demo_mode(True)
    try:
        admin_resp = await client.post("/api/auth/demo-login", json={"role": "ADMIN"})
        assert admin_resp.status_code == 403

        bad_resp = await client.post("/api/auth/demo-login", json={"role": "SUPERUSER"})
        assert bad_resp.status_code == 422
    finally:
        app.dependency_overrides.pop(get_settings, None)

    _enable_demo_mode(False)
    try:
        disabled = await client.post("/api/auth/demo-login", json={"role": "PATIENT"})
        assert disabled.status_code == 403
    finally:
        app.dependency_overrides.pop(get_settings, None)


async def test_demo_users_blocked_from_admin_writes_and_real_data(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    """Demo users cannot access Admin, mutate records, or view real production data."""
    now = datetime.now(UTC)
    real_admin = User(
        email="real.admin.demo@example.com",
        password_hash=hash_password(STRONG_PASS),
        full_name="Real System Admin",
        role=UserRole.ADMIN,
        account_status=AccountStatus.ACTIVE,
        is_email_verified=True,
        failed_login_attempts=2,
    )
    real_patient = User(
        email="real.patient.secret@example.com",
        password_hash=hash_password(STRONG_PASS),
        full_name="Real Confidential Patient",
        role=UserRole.PATIENT,
        account_status=AccountStatus.ACTIVE,
        is_email_verified=True,
    )
    real_doctor = User(
        email="real.doctor.secret@example.com",
        password_hash=hash_password(STRONG_PASS),
        full_name="Dr. Real Confidential",
        role=UserRole.DOCTOR,
        account_status=AccountStatus.ACTIVE,
        is_email_verified=True,
    )
    db_session.add_all([real_admin, real_patient, real_doctor])
    await db_session.flush()

    db_session.add(
        PatientProfile(
            user_id=real_patient.id,
            patient_code="REAL-PAT-999",
            city="Dallas",
        )
    )
    db_session.add(
        DoctorProfile(
            user_id=real_doctor.id,
            license_number="REAL-LIC-999",
            qualifications="MD",
            specialization="Cardiology",
            verification_status=ApprovalStatus.APPROVED,
        )
    )
    real_loc = CampLocation(
        name="Real Confidential Clinic",
        address_line="999 Private Rd",
        city="Dallas",
        max_stations=4,
    )
    db_session.add(real_loc)
    await db_session.flush()

    real_camp = HealthCamp(
        location_id=real_loc.id,
        title="Real Production Health Camp",
        description="Confidential production camp",
        start_datetime=now + timedelta(days=2),
        end_datetime=now + timedelta(days=2, hours=5),
        max_capacity=50,
        status=CampStatus.UPCOMING,
        lifecycle_state=CampLifecycleState.REGISTRATION_OPEN,
        is_demo=False,
    )
    db_session.add(real_camp)
    await db_session.flush()

    db_session.add(
        MedicalRecord(
            record_reference="REAL-REC-999",
            patient_user_id=real_patient.id,
            assigned_doctor_id=real_doctor.id,
            camp_id=real_camp.id,
            record_type="CONSULTATION_NOTE",
            title="Real Confidential Record",
            encrypted_summary=encrypt_field("Real confidential summary"),
            observations_encrypted=encrypt_field("Real clinical notes"),
            diagnosis_encrypted=encrypt_field("Confidential Real Diagnosis"),
        )
    )
    await db_session.commit()

    _enable_demo_mode(True)
    try:
        # 1. Demo Patient cannot see real camps, real records, or Admin routes, and cannot mutate
        pat_login = await client.post("/api/auth/demo-login", json={"role": "PATIENT"})
        assert pat_login.status_code == 200
        pat_headers = {"Authorization": f"Bearer {pat_login.json()['access_token']}"}

        admin_blocked = await client.get("/api/admin/overview", headers=pat_headers)
        assert admin_blocked.status_code == 403

        pat_camps = await client.get("/api/patient/camps", headers=pat_headers)
        assert pat_camps.status_code == 200
        camp_titles = [c["title"] for c in pat_camps.json()["items"]]
        assert "Real Production Health Camp" not in camp_titles
        assert any("[Demo]" in t for t in camp_titles)

        pat_records = await client.get(
            "/api/patient/medical-records", headers=pat_headers
        )
        assert pat_records.status_code == 200
        assert all(
            r.get("title") != "Real Confidential Record"
            and "Confidential Real Diagnosis" not in (r.get("diagnosis") or "")
            for r in pat_records.json()
        )

        pat_write = await client.post(
            f"/api/patient/camps/{real_camp.id}/register",
            headers=pat_headers,
            json={"notes": "attempt"},
        )
        assert pat_write.status_code == 403

        # 2. Demo Organizer cannot see real doctors or real locations, and cannot create camps
        org_login = await client.post("/api/auth/demo-login", json={"role": "ORGANIZER"})
        assert org_login.status_code == 200
        org_headers = {"Authorization": f"Bearer {org_login.json()['access_token']}"}

        org_docs = await client.get("/api/organizer/doctors", headers=org_headers)
        assert org_docs.status_code == 200
        doc_names = [d["full_name"] for d in org_docs.json()]
        assert "Dr. Real Confidential" not in doc_names
        assert "Dr. Meera Demo" in doc_names

        org_locs = await client.get("/api/organizer/locations", headers=org_headers)
        assert org_locs.status_code == 200
        assert all(
            loc["name"] != "Real Confidential Clinic" for loc in org_locs.json()
        )

        org_write = await client.post(
            "/api/organizer/camps",
            headers=org_headers,
            json={
                "title": "Blocked Demo Camp",
                "location_id": str(real_loc.id),
                "start_datetime": (now + timedelta(days=3)).isoformat(),
                "end_datetime": (now + timedelta(days=3, hours=4)).isoformat(),
                "max_capacity": 50,
            },
        )
        assert org_write.status_code == 403

        # 3. Demo Doctor cannot access real patient records or create prescriptions
        doc_login = await client.post("/api/auth/demo-login", json={"role": "DOCTOR"})
        assert doc_login.status_code == 200
        doc_headers = {"Authorization": f"Bearer {doc_login.json()['access_token']}"}

        doc_patients = await client.get("/api/doctor/patients", headers=doc_headers)
        assert doc_patients.status_code == 200
        assert all(
            p.get("full_name") != "Real Confidential Patient"
            and p.get("patient_name") != "Real Confidential Patient"
            for p in doc_patients.json()
        )

        # 4. Real Admin login still works and demo login did not alter real lockout counters
        await db_session.refresh(real_admin)
        assert real_admin.failed_login_attempts == 2
        real_admin_login = await client.post(
            "/api/auth/login",
            json={"email": "real.admin.demo@example.com", "password": STRONG_PASS},
        )
        assert real_admin_login.status_code == 200
        assert real_admin_login.json()["user"]["is_demo"] is False
    finally:
        app.dependency_overrides.pop(get_settings, None)


async def test_demo_analytics_filters_isolated_from_real_data(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    """Analytics filter dropdowns strictly isolate demo and real locations/doctors/camps."""
    now = datetime.now(UTC)
    real_admin = User(
        email="real.analytics.admin@example.com",
        password_hash=hash_password(STRONG_PASS),
        full_name="Real Analytics Admin",
        role=UserRole.ADMIN,
        account_status=AccountStatus.ACTIVE,
        is_email_verified=True,
    )
    real_org = User(
        email="real.analytics.org@example.com",
        password_hash=hash_password(STRONG_PASS),
        full_name="Real Analytics Org",
        role=UserRole.ORGANIZER,
        account_status=AccountStatus.ACTIVE,
        is_email_verified=True,
    )
    real_doc = User(
        email="real.analytics.doc@example.com",
        password_hash=hash_password(STRONG_PASS),
        full_name="Dr. Real Analytics",
        role=UserRole.DOCTOR,
        account_status=AccountStatus.ACTIVE,
        is_email_verified=True,
    )
    db_session.add_all([real_admin, real_org, real_doc])
    await db_session.flush()

    db_session.add(
        OrganizerProfile(
            user_id=real_org.id,
            organization_name="Real Community Trust",
            organization_type="NGO",
            approval_status=ApprovalStatus.APPROVED,
            approved_at=now,
            city="Dallas",
        )
    )
    db_session.add(
        DoctorProfile(
            user_id=real_doc.id,
            license_number="REAL-AN-001",
            qualifications="MD",
            specialization="General Medicine",
            verification_status=ApprovalStatus.APPROVED,
        )
    )
    real_loc = CampLocation(
        created_by_user_id=real_org.id,
        name="Real Analytics Venue",
        address_line="10 Real St",
        city="Dallas",
        max_stations=3,
    )
    db_session.add(real_loc)
    await db_session.flush()

    real_camp = HealthCamp(
        organizer_id=real_org.id,
        location_id=real_loc.id,
        title="Real Analytics Camp",
        description="Real camp",
        start_datetime=now + timedelta(days=2),
        end_datetime=now + timedelta(days=2, hours=4),
        max_capacity=40,
        status=CampStatus.UPCOMING,
        lifecycle_state=CampLifecycleState.REGISTRATION_OPEN,
        is_demo=False,
    )
    db_session.add(real_camp)
    await db_session.commit()

    _enable_demo_mode(True)
    try:
        org_login = await client.post("/api/auth/demo-login", json={"role": "ORGANIZER"})
        assert org_login.status_code == 200
        demo_headers = {"Authorization": f"Bearer {org_login.json()['access_token']}"}

        demo_filters = await client.get(
            "/api/organizer/analytics/command/filters", headers=demo_headers
        )
        assert demo_filters.status_code == 200, demo_filters.text
        payload = demo_filters.json()

        loc_labels = [item["label"] for item in payload["locations"]]
        doc_labels = [item["label"] for item in payload["doctors"]]
        camp_labels = [item["label"] for item in payload["camps"]]

        assert "Real Analytics Venue" not in loc_labels
        assert "PulseCamp Demo Civic Hall" in loc_labels
        assert "Dr. Real Analytics" not in doc_labels
        assert "Dr. Meera Demo" in doc_labels
        assert "Real Analytics Camp" not in camp_labels
        assert any("[Demo]" in title for title in camp_labels)

        admin_login = await client.post(
            "/api/auth/login",
            json={"email": "real.analytics.admin@example.com", "password": STRONG_PASS},
        )
        assert admin_login.status_code == 200
        admin_headers = {"Authorization": f"Bearer {admin_login.json()['access_token']}"}

        real_filters = await client.get(
            "/api/admin/analytics/filters", headers=admin_headers
        )
        assert real_filters.status_code == 200, real_filters.text
        real_payload = real_filters.json()

        assert "Real Analytics Venue" in [i["label"] for i in real_payload["locations"]]
        assert "PulseCamp Demo Civic Hall" not in [
            i["label"] for i in real_payload["locations"]
        ]
        assert "Dr. Real Analytics" in [i["label"] for i in real_payload["doctors"]]
        assert "Dr. Meera Demo" not in [i["label"] for i in real_payload["doctors"]]
        assert "Real Analytics Camp" in [i["label"] for i in real_payload["camps"]]
        assert all("[Demo]" not in i["label"] for i in real_payload["camps"])
        assert "PulseCamp Demo Community Trust" not in [
            i["label"] for i in real_payload["organizations"]
        ]
    finally:
        app.dependency_overrides.pop(get_settings, None)


async def test_demo_camp_detail_checkin_and_write_method_isolation(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    """Camp detail and check-in endpoints enforce demo/real isolation; PUT/PATCH/DELETE blocked."""
    now = datetime.now(UTC)
    real_patient = User(
        email="real.detail.patient@example.com",
        password_hash=hash_password(STRONG_PASS),
        full_name="Real Detail Patient",
        role=UserRole.PATIENT,
        account_status=AccountStatus.ACTIVE,
        is_email_verified=True,
    )
    db_session.add(real_patient)
    await db_session.flush()
    db_session.add(PatientProfile(user_id=real_patient.id, patient_code="REAL-DET-1"))

    real_loc = CampLocation(
        name="Real Detail Clinic",
        address_line="55 Main St",
        city="Austin",
        max_stations=2,
    )
    db_session.add(real_loc)
    await db_session.flush()

    real_camp = HealthCamp(
        location_id=real_loc.id,
        title="Real Public Detail Camp",
        description="Public real camp",
        start_datetime=now + timedelta(days=3),
        end_datetime=now + timedelta(days=3, hours=4),
        max_capacity=60,
        status=CampStatus.UPCOMING,
        lifecycle_state=CampLifecycleState.REGISTRATION_OPEN,
        is_demo=False,
    )
    db_session.add(real_camp)
    await db_session.commit()

    _enable_demo_mode(True)
    try:
        pat_login = await client.post("/api/auth/demo-login", json={"role": "PATIENT"})
        assert pat_login.status_code == 200
        demo_pat_headers = {"Authorization": f"Bearer {pat_login.json()['access_token']}"}

        vol_login = await client.post("/api/auth/demo-login", json={"role": "VOLUNTEER"})
        assert vol_login.status_code == 200
        demo_vol_headers = {"Authorization": f"Bearer {vol_login.json()['access_token']}"}

        org_login = await client.post("/api/auth/demo-login", json={"role": "ORGANIZER"})
        assert org_login.status_code == 200
        demo_org_headers = {"Authorization": f"Bearer {org_login.json()['access_token']}"}

        demo_camp = (
            await db_session.execute(
                select(HealthCamp).where(HealthCamp.is_demo.is_(True)).limit(1)
            )
        ).scalar_one()

        # Demo patient denied real public camp, allowed demo camp
        assert (
            await client.get(f"/api/camps/{real_camp.id}", headers=demo_pat_headers)
        ).status_code == 404
        assert (
            await client.get(f"/api/camps/{demo_camp.id}", headers=demo_pat_headers)
        ).status_code == 200

        # Real patient allowed real public camp, denied demo camp
        real_login = await client.post(
            "/api/auth/login",
            json={"email": "real.detail.patient@example.com", "password": STRONG_PASS},
        )
        assert real_login.status_code == 200
        real_pat_headers = {"Authorization": f"Bearer {real_login.json()['access_token']}"}

        assert (
            await client.get(f"/api/camps/{demo_camp.id}", headers=real_pat_headers)
        ).status_code == 404
        assert (
            await client.get(f"/api/camps/{real_camp.id}", headers=real_pat_headers)
        ).status_code == 200

        # Demo volunteer & organizer denied check-in overview for real camp
        assert (
            await client.get(
                f"/api/checkin/camps/{real_camp.id}/overview",
                headers=demo_vol_headers,
            )
        ).status_code == 404
        assert (
            await client.get(
                f"/api/checkin/camps/{real_camp.id}/overview",
                headers=demo_org_headers,
            )
        ).status_code == 404

        # PUT, PATCH, DELETE blocked with 403 for demo users
        assert (
            await client.put(
                "/api/patient/profile",
                headers=demo_pat_headers,
                json={"city": "Blocked"},
            )
        ).status_code == 403
        assert (
            await client.patch(
                f"/api/camps/{demo_camp.id}",
                headers=demo_org_headers,
                json={"title": "Blocked"},
            )
        ).status_code == 403
        assert (
            await client.delete(
                f"/api/camps/{demo_camp.id}/checklist/00000000-0000-0000-0000-000000000001",
                headers=demo_org_headers,
            )
        ).status_code == 403
    finally:
        app.dependency_overrides.pop(get_settings, None)


async def test_concurrent_first_time_demo_provisioning_is_safe(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    """Simultaneous first-time demo logins succeed without duplicates or real-data edits."""
    real_user = User(
        email="real.concurrent.user@example.com",
        password_hash=hash_password(STRONG_PASS),
        full_name="Real Untouched User",
        role=UserRole.PATIENT,
        account_status=AccountStatus.ACTIVE,
        is_email_verified=True,
    )
    db_session.add(real_user)
    await db_session.commit()

    _enable_demo_mode(True)
    try:
        responses = await asyncio.gather(
            client.post("/api/auth/demo-login", json={"role": "PATIENT"}),
            client.post("/api/auth/demo-login", json={"role": "DOCTOR"}),
            client.post("/api/auth/demo-login", json={"role": "ORGANIZER"}),
            client.post("/api/auth/demo-login", json={"role": "VOLUNTEER"}),
            client.post("/api/auth/demo-login", json={"role": "PATIENT"}),
        )
        for resp in responses:
            assert resp.status_code == 200, resp.text
            assert resp.json()["user"]["is_demo"] is True

        demo_user_count = (
            await db_session.execute(
                select(func.count()).select_from(User).where(User.is_demo.is_(True))
            )
        ).scalar_one()
        assert demo_user_count == 4

        demo_camp_count = (
            await db_session.execute(
                select(func.count())
                .select_from(HealthCamp)
                .where(HealthCamp.is_demo.is_(True))
            )
        ).scalar_one()
        assert demo_camp_count == 2

        demo_reg_count = (
            await db_session.execute(
                select(func.count())
                .select_from(CampRegistration)
                .where(CampRegistration.registration_code == "DEMO-REG-001")
            )
        ).scalar_one()
        assert demo_reg_count == 1

        await db_session.refresh(real_user)
        assert real_user.is_demo is False
        assert real_user.role == UserRole.PATIENT
    finally:
        app.dependency_overrides.pop(get_settings, None)


async def test_public_appointment_slots_and_availability_visibility(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    """Public slots/availability exclude demo, draft, and pending-approval camps."""
    now = datetime.now(UTC).replace(minute=0, second=0, microsecond=0)
    real_pat = User(
        email="real.public.slots.pat@example.com",
        password_hash=hash_password(STRONG_PASS),
        full_name="Real Public Slots Patient",
        role=UserRole.PATIENT,
        account_status=AccountStatus.ACTIVE,
        is_email_verified=True,
    )
    real_doc = User(
        email="real.public.slots.doc@example.com",
        password_hash=hash_password(STRONG_PASS),
        full_name="Dr. Real Public Slots",
        role=UserRole.DOCTOR,
        account_status=AccountStatus.ACTIVE,
        is_email_verified=True,
    )
    db_session.add_all([real_pat, real_doc])
    await db_session.flush()
    db_session.add(PatientProfile(user_id=real_pat.id, patient_code="REAL-PUB-PAT-1"))
    db_session.add(
        DoctorProfile(
            user_id=real_doc.id,
            license_number="REAL-PUB-001",
            qualifications="MD",
            specialization="General Medicine",
            verification_status=ApprovalStatus.APPROVED,
        )
    )
    loc = CampLocation(
        name="Public Slots Venue",
        address_line="200 Public Way",
        city="Austin",
        max_stations=4,
    )
    db_session.add(loc)
    await db_session.flush()

    camp_start = (now + timedelta(days=2)).replace(
        hour=8, minute=0, second=0, microsecond=0
    )
    camp_end = camp_start + timedelta(hours=6)

    public_camp = HealthCamp(
        location_id=loc.id,
        title="Real Public Open Camp",
        description="Open public camp",
        start_datetime=camp_start,
        end_datetime=camp_end,
        max_capacity=40,
        status=CampStatus.UPCOMING,
        lifecycle_state=CampLifecycleState.REGISTRATION_OPEN,
        is_demo=False,
    )
    draft_camp = HealthCamp(
        location_id=loc.id,
        title="Internal Draft Camp",
        description="Draft camp",
        start_datetime=camp_start,
        end_datetime=camp_end,
        max_capacity=40,
        status=CampStatus.UPCOMING,
        lifecycle_state=CampLifecycleState.DRAFT,
        is_demo=False,
    )
    pending_camp = HealthCamp(
        location_id=loc.id,
        title="Pending Approval Camp",
        description="Pending camp",
        start_datetime=camp_start,
        end_datetime=camp_end,
        max_capacity=40,
        status=CampStatus.UPCOMING,
        lifecycle_state=CampLifecycleState.PENDING_APPROVAL,
        is_demo=False,
    )
    db_session.add_all([public_camp, draft_camp, pending_camp])
    await db_session.flush()

    db_session.add_all(
        [
            CampDoctorAssignment(camp_id=public_camp.id, doctor_user_id=real_doc.id),
            CampDoctorAssignment(camp_id=draft_camp.id, doctor_user_id=real_doc.id),
            CampDoctorAssignment(camp_id=pending_camp.id, doctor_user_id=real_doc.id),
            DoctorWeeklyAvailability(
                doctor_user_id=real_doc.id,
                camp_id=public_camp.id,
                day_of_week=camp_start.weekday(),
                start_time="09:00",
                end_time="11:00",
                slot_duration_minutes=30,
                is_active=True,
            ),
            DoctorWeeklyAvailability(
                doctor_user_id=real_doc.id,
                camp_id=draft_camp.id,
                day_of_week=camp_start.weekday(),
                start_time="12:00",
                end_time="13:00",
                slot_duration_minutes=30,
                is_active=True,
            ),
        ]
    )
    await db_session.commit()

    _enable_demo_mode(True)
    try:
        # Provision demo environment (creates demo doctor + demo camps)
        doc_login = await client.post("/api/auth/demo-login", json={"role": "DOCTOR"})
        assert doc_login.status_code == 200
        demo_doc_id = doc_login.json()["user"]["id"]
        demo_doc_headers = {"Authorization": f"Bearer {doc_login.json()['access_token']}"}

        pat_login = await client.post("/api/auth/demo-login", json={"role": "PATIENT"})
        assert pat_login.status_code == 200
        demo_pat_headers = {"Authorization": f"Bearer {pat_login.json()['access_token']}"}

        real_pat_login = await client.post(
            "/api/auth/login",
            json={"email": "real.public.slots.pat@example.com", "password": STRONG_PASS},
        )
        assert real_pat_login.status_code == 200
        real_pat_headers = {
            "Authorization": f"Bearer {real_pat_login.json()['access_token']}"
        }

        # 1. Real user /api/appointments/slots excludes demo, draft, and pending camps
        slots_resp = await client.get(
            "/api/appointments/slots",
            headers=real_pat_headers,
            params={"fallback_legacy": "true"},
        )
        assert slots_resp.status_code == 200, slots_resp.text
        slot_titles = {s["camp_title"] for s in slots_resp.json()["slots"]}
        assert "Real Public Open Camp" in slot_titles
        assert "Internal Draft Camp" not in slot_titles
        assert "Pending Approval Camp" not in slot_titles
        assert all("[Demo]" not in title for title in slot_titles)

        # 2. Fallback recommendations also exclude draft, pending, and demo camps
        far_date = (now + timedelta(days=30)).date().isoformat()
        rec_resp = await client.get(
            "/api/appointments/slots",
            headers=real_pat_headers,
            params={"target_date": far_date, "fallback_legacy": "true"},
        )
        assert rec_resp.status_code == 200, rec_resp.text
        rec_data = rec_resp.json()["recommendations"]
        rec_titles = {
            s["camp_title"] for s in rec_data["less_congested_slots"]
        } | {c["camp_title"] for c in rec_data["nearby_camps"]}
        assert "Real Public Open Camp" in rec_titles
        assert "Internal Draft Camp" not in rec_titles
        assert "Pending Approval Camp" not in rec_titles
        assert all("[Demo]" not in title for title in rec_titles)

        # 3. Availability bundle for real user exposes only real public camp titles
        avail_resp = await client.get(
            "/api/appointments/availability",
            headers=real_pat_headers,
            params={"doctor_user_id": str(real_doc.id)},
        )
        assert avail_resp.status_code == 200, avail_resp.text
        avail_titles = {
            r["camp_title"] for r in avail_resp.json()["weekly_rules"] if r["camp_title"]
        }
        assert "Real Public Open Camp" in avail_titles
        assert "Internal Draft Camp" not in avail_titles

        # Real user querying demo doctor availability exposes no demo camp titles
        demo_avail = await client.get(
            "/api/appointments/availability",
            headers=real_pat_headers,
            params={"doctor_user_id": demo_doc_id},
        )
        assert demo_avail.status_code == 200
        assert demo_avail.json()["weekly_rules"] == []

        # 4. Demo patient querying slots never sees real camps
        demo_slots = await client.get(
            "/api/appointments/slots",
            headers=demo_pat_headers,
            params={"fallback_legacy": "true"},
        )
        assert demo_slots.status_code == 200
        demo_slot_titles = {s["camp_title"] for s in demo_slots.json()["slots"]}
        assert "Real Public Open Camp" not in demo_slot_titles
        assert "Internal Draft Camp" not in demo_slot_titles

        # 5. Demo doctor's authenticated calendar still works
        demo_cal = await client.get(
            "/api/doctor/schedule", headers=demo_doc_headers
        )
        assert demo_cal.status_code == 200
    finally:
        app.dependency_overrides.pop(get_settings, None)
