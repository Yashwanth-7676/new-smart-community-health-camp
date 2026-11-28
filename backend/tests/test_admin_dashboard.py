"""Tests for Step 07 Admin Dashboard APIs, pagination, analytics, and RBAC."""

from datetime import UTC, datetime, timedelta

from httpx import AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.security import hash_password
from app.models.operations import (
    Appointment,
    AppointmentStatus,
    AttendanceStatus,
)
from app.models.user import AccountStatus, User, UserRole
from app.services.email_service import EmailService

STRONG_PASS = "PulseAdmin#2026"


async def _seed_admin(db: AsyncSession, email: str = "adm.ops@schcms-demo.org") -> User:
    admin = User(
        email=email,
        password_hash=hash_password(STRONG_PASS),
        full_name="Ops Admin",
        role=UserRole.ADMIN,
        account_status=AccountStatus.ACTIVE,
        is_email_verified=True,
        privacy_consent_at=datetime.now(UTC),
    )
    db.add(admin)
    await db.commit()
    return admin


async def _login(client: AsyncClient, email: str) -> str:
    resp = await client.post(
        "/api/auth/login",
        json={"email": email, "password": STRONG_PASS, "remember_me": False},
    )
    assert resp.status_code == 200, resp.text
    return resp.json()["access_token"]


async def _register_verify(
    client: AsyncClient,
    mailer: EmailService,
    *,
    role: str,
    email: str,
    full_name: str,
    extra: dict | None = None,
) -> dict:
    resp = await client.post(
        "/api/auth/register",
        json={
            "role": role,
            "full_name": full_name,
            "email": email,
            "phone": "+15550199999",
            "password": STRONG_PASS,
            "confirm_password": STRONG_PASS,
            "privacy_consent": True,
            **(extra or {}),
        },
    )
    assert resp.status_code == 201, resp.text
    tok = mailer.outbox[-1].token_preview
    assert tok
    ver = await client.post("/api/auth/verify-email", json={"token": tok})
    assert ver.status_code == 200
    return ver.json()


async def test_admin_endpoints_reject_non_admin(
    client: AsyncClient, test_mailer: EmailService
) -> None:
    """Non-admin users receive 403 and unauthenticated requests receive 401."""
    for path in (
        "/api/admin/camps",
        "/api/admin/patients",
        "/api/admin/doctors",
        "/api/admin/organizers",
        "/api/admin/volunteers",
        "/api/admin/appointments",
        "/api/admin/analytics",
        "/api/admin/notifications",
        "/api/admin/settings",
    ):
        assert (await client.get(path)).status_code == 401

    await _register_verify(
        client,
        test_mailer,
        role="PATIENT",
        email="pat.guard@example.com",
        full_name="Patient Guard",
    )
    pat_token = await _login(client, "pat.guard@example.com")
    for path in (
        "/api/admin/camps",
        "/api/admin/patients",
        "/api/admin/analytics",
        "/api/admin/settings",
    ):
        resp = await client.get(path, headers={"Authorization": f"Bearer {pat_token}"})
        assert resp.status_code == 403


async def test_admin_full_operations_workflow(
    client: AsyncClient,
    test_mailer: EmailService,
    db_session: AsyncSession,
) -> None:
    """Verify KPIs, camps CRUD, user lists, approvals, appointments, analytics, and settings."""
    admin = await _seed_admin(db_session)
    admin_headers = {"Authorization": f"Bearer {await _login(client, admin.email)}"}

    # Initial zero state for camps/appointments
    ov0 = await client.get("/api/admin/overview", headers=admin_headers)
    assert ov0.status_code == 200
    assert ov0.json()["total_camps"] == 0
    assert ov0.json()["total_appointments"] == 0

    # Register users across roles
    pat = await _register_verify(
        client,
        test_mailer,
        role="PATIENT",
        email="pat.ops@example.com",
        full_name="Pat Ops",
        extra={"city": "North Ward"},
    )
    doc = await _register_verify(
        client,
        test_mailer,
        role="DOCTOR",
        email="doc.ops@example.com",
        full_name="Dr. Ops",
        extra={
            "license_number": "OPS-DOC-777",
            "qualifications": "MBBS, MD",
            "specialization": "Cardiology",
        },
    )
    org = await _register_verify(
        client,
        test_mailer,
        role="ORGANIZER",
        email="org.ops@example.com",
        full_name="Org Ops",
        extra={"organization_name": "North Civic Care", "organization_type": "NGO"},
    )
    vol = await _register_verify(
        client,
        test_mailer,
        role="VOLUNTEER",
        email="vol.ops@example.com",
        full_name="Vol Ops",
        extra={"experience_summary": "Triage", "availability": "Saturdays"},
    )

    # Admin should have unread approval notifications for Doctor & Organizer registration
    notifs = await client.get("/api/admin/notifications", headers=admin_headers)
    assert notifs.status_code == 200
    assert notifs.json()["unread_count"] >= 2
    first_notif_id = notifs.json()["items"][0]["id"]

    mark_one = await client.patch(
        f"/api/admin/notifications/{first_notif_id}/read",
        headers=admin_headers,
    )
    assert mark_one.status_code == 200

    # Create location
    loc_resp = await client.post(
        "/api/admin/locations",
        json={
            "name": "North Civic Auditorium",
            "address_line": "42 Health Blvd",
            "city": "North Ward",
            "max_stations": 6,
        },
        headers=admin_headers,
    )
    assert loc_resp.status_code == 201
    loc_id = loc_resp.json()["id"]

    # Assigning unverified doctor to camp must fail with 400
    now = datetime.now(UTC)
    bad_camp = await client.post(
        "/api/admin/camps",
        json={
            "title": "Blocked Unverified Camp",
            "description": "Should reject unverified doctor assignment.",
            "location_id": loc_id,
            "start_datetime": (now + timedelta(days=2)).isoformat(),
            "end_datetime": (now + timedelta(days=2, hours=4)).isoformat(),
            "max_capacity": 80,
            "doctor_user_ids": [doc["id"]],
        },
        headers=admin_headers,
    )
    assert bad_camp.status_code == 400

    # Approve doctor and organizer
    assert (
        await client.patch(
            f"/api/admin/doctors/{doc['id']}/verify",
            json={"decision": "APPROVED", "notes": "Valid license"},
            headers=admin_headers,
        )
    ).status_code == 200
    assert (
        await client.patch(
            f"/api/admin/organizers/{org['id']}/approve",
            json={"decision": "APPROVED", "notes": "Verified NGO"},
            headers=admin_headers,
        )
    ).status_code == 200

    # Create two camps for pagination, search, and filtering
    camp1_resp = await client.post(
        "/api/admin/camps",
        json={
            "title": "Cardiac Screening Camp",
            "description": "Preventive cardiac and blood pressure community camp.",
            "location_id": loc_id,
            "organizer_id": org["id"],
            "specialties": ["Cardiology", "General Checkup"],
            "start_datetime": (now + timedelta(days=4)).isoformat(),
            "end_datetime": (now + timedelta(days=4, hours=5)).isoformat(),
            "max_capacity": 120,
            "status": "UPCOMING",
            "doctor_user_ids": [doc["id"]],
            "volunteer_user_ids": [vol["id"]],
        },
        headers=admin_headers,
    )
    assert camp1_resp.status_code == 201
    camp1_id = camp1_resp.json()["id"]

    camp2_resp = await client.post(
        "/api/admin/camps",
        json={
            "title": "Pediatric Wellness Drive",
            "description": "Completed wellness camp archive test.",
            "location_id": loc_id,
            "specialties": ["Pediatrics"],
            "start_datetime": (now - timedelta(days=3)).isoformat(),
            "end_datetime": (now - timedelta(days=3, hours=-4)).isoformat(),
            "max_capacity": 60,
            "status": "COMPLETED",
        },
        headers=admin_headers,
    )
    assert camp2_resp.status_code == 201

    # Update camp1 capacity
    patch_camp = await client.patch(
        f"/api/admin/camps/{camp1_id}",
        json={"max_capacity": 140},
        headers=admin_headers,
    )
    assert patch_camp.status_code == 200
    assert patch_camp.json()["max_capacity"] == 140

    # Search, filter & paginate camps
    camps_page = await client.get(
        "/api/admin/camps?search=Cardiac&status_filter=UPCOMING&page=1&page_size=1",
        headers=admin_headers,
    )
    assert camps_page.status_code == 200
    assert camps_page.json()["total"] == 1
    assert camps_page.json()["items"][0]["assigned_doctors_count"] == 1

    # Seed an appointment in DB and verify appointments + registrations + analytics
    from uuid import UUID

    appt = Appointment(
        camp_id=UUID(camp1_id),
        patient_user_id=UUID(pat["id"]),
        doctor_user_id=UUID(doc["id"]),
        slot_start=now + timedelta(days=4, hours=1),
        slot_end=now + timedelta(days=4, hours=1, minutes=20),
        status=AppointmentStatus.UPCOMING,
        attendance_status=AttendanceStatus.REGISTERED,
        reason="BP check",
    )
    db_session.add(appt)
    await db_session.commit()

    regs = await client.get(
        f"/api/admin/camps/{camp1_id}/registrations",
        headers=admin_headers,
    )
    assert regs.status_code == 200
    assert len(regs.json()) == 1
    assert regs.json()[0]["patient_name"] == "Pat Ops"

    appts = await client.get(
        "/api/admin/appointments?search=Cardiac&status_filter=UPCOMING",
        headers=admin_headers,
    )
    assert appts.status_code == 200
    assert appts.json()["total_count"] == 1
    assert appts.json()["upcoming_count"] == 1

    # Role-specific user lists & global search
    for endpoint in (
        "/api/admin/patients?search=Pat",
        "/api/admin/doctors?search=Cardiology",
        "/api/admin/organizers?search=Civic",
        "/api/admin/volunteers?search=Vol",
    ):
        r = await client.get(endpoint, headers=admin_headers)
        assert r.status_code == 200
        assert r.json()["total"] >= 1

    search_resp = await client.get("/api/admin/search?q=Cardiac", headers=admin_headers)
    assert search_resp.status_code == 200
    assert len(search_resp.json()["hits"]) >= 1

    # Analytics reflects real DB counts
    analytics = await client.get("/api/admin/analytics?days=30", headers=admin_headers)
    assert analytics.status_code == 200
    assert len(analytics.json()["camp_status_breakdown"]) >= 2

    # Mark all notifications read
    read_all = await client.post("/api/admin/notifications/read-all", headers=admin_headers)
    assert read_all.status_code == 200

    # Settings persistence
    put_settings = await client.put(
        "/api/admin/settings",
        json={"settings": {"camp_default_capacity": "200"}},
        headers=admin_headers,
    )
    assert put_settings.status_code == 200
    assert any(
        s["key"] == "camp_default_capacity" and s["value"] == "200"
        for s in put_settings.json()
    )

    # Audit logs recorded camp creation & update
    logs = await client.get("/api/admin/audit-logs?search=CAMP", headers=admin_headers)
    assert logs.status_code == 200
    assert logs.json()["total"] >= 2
