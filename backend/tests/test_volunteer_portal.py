"""Step 11 tests for Volunteer Portal workflows, attendance, assistance, and RBAC."""

from datetime import UTC, datetime, timedelta
from uuid import UUID

from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.security import hash_password
from app.models.auth import AuthAuditLog
from app.models.operations import (
    CampVolunteerAssignment,
    Notification,
    NotificationCategory,
    VolunteerAssignmentStatus,
    VolunteerTask,
    VolunteerTaskPriority,
    VolunteerTaskStatus,
)
from app.models.user import AccountStatus, User, UserRole
from app.services.email_service import EmailService

STRONG_PASS = "VolunteerPass#2026"


async def _seed_admin(db: AsyncSession) -> User:
    admin = User(
        email="adm.vol@schcms-demo.org",
        password_hash=hash_password(STRONG_PASS),
        full_name="Vol Ops Admin",
        role=UserRole.ADMIN,
        account_status=AccountStatus.ACTIVE,
        is_email_verified=True,
        privacy_consent_at=datetime.now(UTC),
    )
    db.add(admin)
    await db.commit()
    return admin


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
            "phone": "+15550166666",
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
    return resp.json()


async def _login(client: AsyncClient, email: str) -> str:
    resp = await client.post(
        "/api/auth/login",
        json={"email": email, "password": STRONG_PASS, "remember_me": False},
    )
    assert resp.status_code == 200, resp.text
    return resp.json()["access_token"]


async def test_volunteer_routes_reject_non_volunteer_and_clinical_endpoints(
    client: AsyncClient, db_session: AsyncSession, test_mailer: EmailService
) -> None:
    await _seed_admin(db_session)
    pat_res = await _register_verify(
        client,
        test_mailer,
        role="PATIENT",
        email="notavol@example.com",
        full_name="Patient NotVol",
    )
    await _register_verify(
        client,
        test_mailer,
        role="VOLUNTEER",
        email="vol.rbac@example.com",
        full_name="RBAC Volunteer",
        extra={"experience_summary": "Check-in support", "availability": "Weekends"},
    )

    pat_tok = await _login(client, "notavol@example.com")
    vol_tok = await _login(client, "vol.rbac@example.com")

    assert (
        await client.get(
            "/api/volunteer/overview", headers={"Authorization": f"Bearer {pat_tok}"}
        )
    ).status_code == 403

    # Volunteer blocked from clinical endpoints & patient records
    for path in (
        f"/api/records/patients/{pat_res['user']['id']}",
        "/api/patient/medical-records",
        f"/api/doctor/patients/{pat_res['user']['id']}",
    ):
        assert (
            await client.get(path, headers={"Authorization": f"Bearer {vol_tok}"})
        ).status_code == 403


async def test_volunteer_portal_workflows_attendance_and_idor_isolation(
    client: AsyncClient, db_session: AsyncSession, test_mailer: EmailService
) -> None:
    await _seed_admin(db_session)
    adm_hdr = {
        "Authorization": f"Bearer {await _login(client, 'adm.vol@schcms-demo.org')}"
    }

    org_res = await _register_verify(
        client,
        test_mailer,
        role="ORGANIZER",
        email="org.vol@example.com",
        full_name="Civic Organizer",
        extra={"organization_name": "Care Outreach Org", "organization_type": "NGO"},
    )
    vol_a_res = await _register_verify(
        client,
        test_mailer,
        role="VOLUNTEER",
        email="vol.alpha@example.com",
        full_name="Volunteer Alpha",
        extra={"experience_summary": "Queue lead", "availability": "Weekdays"},
    )
    vol_b_res = await _register_verify(
        client,
        test_mailer,
        role="VOLUNTEER",
        email="vol.beta@example.com",
        full_name="Volunteer Beta",
        extra={"experience_summary": "Triage desk", "availability": "Weekends"},
    )
    pat_res = await _register_verify(
        client,
        test_mailer,
        role="PATIENT",
        email="pat.assist@example.com",
        full_name="WalkIn Patient",
    )

    assert (
        await client.patch(
            f"/api/admin/organizers/{org_res['user']['id']}/approve",
            headers=adm_hdr,
            json={"decision": "APPROVED"},
        )
    ).status_code == 200

    org_hdr = {
        "Authorization": f"Bearer {await _login(client, 'org.vol@example.com')}"
    }
    vol_a_hdr = {
        "Authorization": f"Bearer {await _login(client, 'vol.alpha@example.com')}"
    }
    vol_b_hdr = {
        "Authorization": f"Bearer {await _login(client, 'vol.beta@example.com')}"
    }

    loc = (
        await client.post(
            "/api/organizer/locations",
            headers=org_hdr,
            json={
                "name": "South Field Hall",
                "address_line": "50 Oak Ave",
                "city": "Austin",
                "max_stations": 5,
            },
        )
    ).json()
    now = datetime.now(UTC)
    c1_start = (now + timedelta(days=1)).replace(hour=8, minute=0, second=0, microsecond=0)
    camp1 = (
        await client.post(
            "/api/organizer/camps",
            headers=org_hdr,
            json={
                "title": "South Field Outreach Camp",
                "description": "Community screening and queue operations.",
                "location_id": loc["id"],
                "specialties": ["General Checkup"],
                "start_datetime": c1_start.isoformat(),
                "end_datetime": (c1_start + timedelta(hours=5)).isoformat(),
                "max_capacity": 40,
                "status": "ONGOING",
            },
        )
    ).json()
    camp2 = (
        await client.post(
            "/api/organizer/camps",
            headers=org_hdr,
            json={
                "title": "North Field Camp",
                "description": "Separate volunteer camp.",
                "location_id": loc["id"],
                "specialties": ["General Checkup"],
                "start_datetime": (c1_start + timedelta(days=3)).isoformat(),
                "end_datetime": (c1_start + timedelta(days=3, hours=4)).isoformat(),
                "max_capacity": 20,
                "status": "UPCOMING",
            },
        )
    ).json()

    # Assign Vol Alpha to camp1; Vol Beta to camp2 (and a cancelled assignment on Vol Alpha)
    assert (
        await client.post(
            f"/api/organizer/camps/{camp1['id']}/volunteers",
            headers=org_hdr,
            json={
                "volunteer_user_id": vol_a_res["user"]["id"],
                "station_role": "Registration Desk",
            },
        )
    ).status_code == 200
    assert (
        await client.post(
            f"/api/organizer/camps/{camp2['id']}/volunteers",
            headers=org_hdr,
            json={
                "volunteer_user_id": vol_b_res["user"]["id"],
                "station_role": "Queue Lead",
            },
        )
    ).status_code == 200

    # Seed a cancelled assignment, task, and notification for Vol Alpha
    cancelled_assign = CampVolunteerAssignment(
        camp_id=UUID(camp2["id"]),
        volunteer_user_id=UUID(vol_a_res["user"]["id"]),
        station_role="Cancelled Shift",
        assignment_status=VolunteerAssignmentStatus.CANCELLED,
    )
    task_a = VolunteerTask(
        camp_id=UUID(camp1["id"]),
        volunteer_user_id=UUID(vol_a_res["user"]["id"]),
        assigned_by_user_id=UUID(org_res["user"]["id"]),
        title="Setup Queue Barriers",
        description="Place stanchions at main door.",
        category="Queue Management",
        priority=VolunteerTaskPriority.HIGH,
        status=VolunteerTaskStatus.PENDING,
    )
    notif_a = Notification(
        user_id=UUID(vol_a_res["user"]["id"]),
        category=NotificationCategory.CAMP,
        title="Shift Confirmed",
        body="Arrive 30 minutes early.",
    )
    db_session.add_all([cancelled_assign, task_a, notif_a])
    await db_session.commit()

    # 1. Overview & Assignments isolation
    ov_a = (await client.get("/api/volunteer/overview", headers=vol_a_hdr)).json()
    assert ov_a["assigned_camps"] == 2
    assert ov_a["pending_tasks"] == 1

    assigns_a = (
        await client.get("/api/volunteer/assignments", headers=vol_a_hdr)
    ).json()
    assign_a_active = next(
        a for a in assigns_a if a["camp_id"] == camp1["id"]
    )
    assign_b_list = (
        await client.get("/api/volunteer/assignments", headers=vol_b_hdr)
    ).json()
    assign_b_id = assign_b_list[0]["assignment_id"]

    # Vol A blocked from Vol B assignment
    assert (
        await client.get(
            f"/api/volunteer/assignments/{assign_b_id}", headers=vol_a_hdr
        )
    ).status_code == 403

    # 2. Task ownership & status transitions
    assert (
        await client.patch(
            f"/api/volunteer/tasks/{task_a.id}",
            headers=vol_b_hdr,
            json={"status": "IN_PROGRESS"},
        )
    ).status_code == 403

    started_task = (
        await client.patch(
            f"/api/volunteer/tasks/{task_a.id}",
            headers=vol_a_hdr,
            json={"status": "IN_PROGRESS"},
        )
    ).json()
    assert started_task["status"] == "IN_PROGRESS"

    completed_task = (
        await client.patch(
            f"/api/volunteer/tasks/{task_a.id}",
            headers=vol_a_hdr,
            json={"status": "COMPLETED"},
        )
    ).json()
    assert completed_task["status"] == "COMPLETED"
    assert completed_task["completed_at"] is not None

    # 3. Attendance check-in/out guards (duplicate, premature check-out, cancelled, cross-vol)
    assert (
        await client.post(
            "/api/volunteer/attendance/check-in",
            headers=vol_b_hdr,
            json={"assignment_id": assign_a_active["assignment_id"]},
        )
    ).status_code == 403
    assert (
        await client.post(
            "/api/volunteer/attendance/check-in",
            headers=vol_a_hdr,
            json={"assignment_id": str(cancelled_assign.id)},
        )
    ).status_code == 400
    assert (
        await client.post(
            "/api/volunteer/attendance/check-out",
            headers=vol_a_hdr,
            json={"assignment_id": assign_a_active["assignment_id"]},
        )
    ).status_code == 400

    ci = await client.post(
        "/api/volunteer/attendance/check-in",
        headers=vol_a_hdr,
        json={"assignment_id": assign_a_active["assignment_id"]},
    )
    assert ci.status_code == 200
    assert ci.json()["assignment_status"] == "CHECKED_IN"
    assert ci.json()["checked_in_at"] is not None

    # Duplicate check-in -> 409
    assert (
        await client.post(
            "/api/volunteer/attendance/check-in",
            headers=vol_a_hdr,
            json={"assignment_id": assign_a_active["assignment_id"]},
        )
    ).status_code == 409

    co = await client.post(
        "/api/volunteer/attendance/check-out",
        headers=vol_a_hdr,
        json={"assignment_id": assign_a_active["assignment_id"]},
    )
    assert co.status_code == 200
    assert co.json()["assignment_status"] == "CHECKED_OUT"

    # 4. Registration assistance (requires assignment, data-minimized)
    assert (
        await client.post(
            "/api/volunteer/registration-assistance",
            headers=vol_a_hdr,
            json={"camp_id": camp2["id"], "patient_identifier": "pat.assist@example.com"},
        )
    ).status_code == 403

    assist = await client.post(
        "/api/volunteer/registration-assistance",
        headers=vol_a_hdr,
        json={
            "camp_id": camp1["id"],
            "patient_identifier": pat_res["user"]["profile"]["patient_code"],
        },
    )
    assert assist.status_code == 201, assist.text
    assert assist.json()["patient_name"] == "WalkIn Patient"
    assert "diagnosis" not in assist.json()

    # 5. Notification ownership & Profile update (role cannot escalate)
    assert (
        await client.patch(
            f"/api/volunteer/notifications/{notif_a.id}/read", headers=vol_b_hdr
        )
    ).status_code == 404
    assert (
        await client.patch(
            f"/api/volunteer/notifications/{notif_a.id}/read", headers=vol_a_hdr
        )
    ).status_code == 200

    prof = (
        await client.patch(
            "/api/volunteer/profile",
            headers=vol_a_hdr,
            json={
                "full_name": "Volunteer Alpha Updated",
                "phone": "+15550123456",
                "emergency_contact": "Sam · +15550190000",
                "experience_summary": "3 years community camp check-in",
                "availability": "Weekdays & Saturdays",
                "skills": ["Triage Desk", "First Aid"],
                "languages_spoken": ["English", "Spanish"],
                "interests": ["Preventive Outreach"],
                "role": "ADMIN",
            },
        )
    ).json()
    assert prof["full_name"] == "Volunteer Alpha Updated"
    assert "Triage Desk" in prof["skills"]

    me = (await client.get("/api/auth/me", headers=vol_a_hdr)).json()
    assert me["role"] == "VOLUNTEER"

    # 6. Audit logs verify security & operational events
    audits = (await db_session.execute(select(AuthAuditLog))).scalars().all()
    actions = {a.action for a in audits}
    assert {
        "VOLUNTEER_IDOR_BLOCKED",
        "VOLUNTEER_CHECKED_IN",
        "VOLUNTEER_CHECKED_OUT",
        "VOLUNTEER_TASK_UPDATED",
        "VOLUNTEER_REGISTRATION_ASSISTED",
    }.issubset(actions)
