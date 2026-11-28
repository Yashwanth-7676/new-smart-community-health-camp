"""Step 10 tests for Organizer Portal, camp operations, coordination, and IDOR prevention."""

from datetime import UTC, datetime, timedelta
from uuid import UUID

from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.security import hash_password
from app.models.auth import AuthAuditLog
from app.models.operations import CampRegistration
from app.models.user import AccountStatus, User, UserRole
from app.services.email_service import EmailService

STRONG_PASS = "OrganizerPass#2026"


async def _seed_admin(db: AsyncSession) -> User:
    admin = User(
        email="adm.org@schcms-demo.org",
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
            "phone": "+15550177777",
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


async def test_organizer_routes_reject_non_organizer_and_pending_organizer(
    client: AsyncClient, db_session: AsyncSession, test_mailer: EmailService
) -> None:
    await _seed_admin(db_session)
    await _register_verify(
        client,
        test_mailer,
        role="PATIENT",
        email="notaorg@example.com",
        full_name="Not Organizer",
    )
    pat_tok = await _login(client, "notaorg@example.com")
    assert (
        await client.get(
            "/api/organizer/overview", headers={"Authorization": f"Bearer {pat_tok}"}
        )
    ).status_code == 403

    await _register_verify(
        client,
        test_mailer,
        role="ORGANIZER",
        email="pendingorg@example.com",
        full_name="Pending Org",
        extra={"organization_name": "Pending Civic Org", "organization_type": "NGO"},
    )
    pend_tok = await _login(client, "pendingorg@example.com")
    for path in (
        "/api/organizer/overview",
        "/api/organizer/camps",
        "/api/organizer/locations",
        "/api/organizer/analytics",
    ):
        assert (
            await client.get(path, headers={"Authorization": f"Bearer {pend_tok}"})
        ).status_code == 403


async def test_organizer_operations_coordination_and_idor_isolation(
    client: AsyncClient, db_session: AsyncSession, test_mailer: EmailService
) -> None:
    await _seed_admin(db_session)
    adm_tok = await _login(client, "adm.org@schcms-demo.org")
    adm_hdr = {"Authorization": f"Bearer {adm_tok}"}

    org_a = await _register_verify(
        client,
        test_mailer,
        role="ORGANIZER",
        email="org.alpha@example.com",
        full_name="Alpha Organizer",
        extra={"organization_name": "Alpha Civic Care", "organization_type": "NGO"},
    )
    org_b = await _register_verify(
        client,
        test_mailer,
        role="ORGANIZER",
        email="org.beta@example.com",
        full_name="Beta Organizer",
        extra={"organization_name": "Beta Health Hub", "organization_type": "Trust"},
    )
    ver_doc = await _register_verify(
        client,
        test_mailer,
        role="DOCTOR",
        email="doc.verified@example.com",
        full_name="Dr. Clara Hayes",
        extra={
            "license_number": "ORG-DOC-101",
            "qualifications": "MBBS, MD",
            "specialization": "Family Medicine",
        },
    )
    unver_doc = await _register_verify(
        client,
        test_mailer,
        role="DOCTOR",
        email="doc.unverified@example.com",
        full_name="Dr. Pending Unverified",
        extra={
            "license_number": "ORG-DOC-999",
            "qualifications": "MBBS",
            "specialization": "General",
        },
    )
    vol = await _register_verify(
        client,
        test_mailer,
        role="VOLUNTEER",
        email="vol.camp@example.com",
        full_name="Sam Volunteer",
        extra={
            "experience_summary": "Triage check-in lead",
            "availability": "Weekends",
        },
    )
    await _register_verify(
        client,
        test_mailer,
        role="PATIENT",
        email="pat.camp@example.com",
        full_name="Camp Patient",
    )

    # Admin approves both organizers & ver_doc (leaves unver_doc pending)
    for org_id in (org_a["user"]["id"], org_b["user"]["id"]):
        assert (
            await client.patch(
                f"/api/admin/organizers/{org_id}/approve",
                headers=adm_hdr,
                json={"decision": "APPROVED"},
            )
        ).status_code == 200
    assert (
        await client.patch(
            f"/api/admin/doctors/{ver_doc['user']['id']}/verify",
            headers=adm_hdr,
            json={"decision": "APPROVED"},
        )
    ).status_code == 200

    org_a_hdr = {"Authorization": f"Bearer {await _login(client, 'org.alpha@example.com')}"}
    org_b_hdr = {"Authorization": f"Bearer {await _login(client, 'org.beta@example.com')}"}
    pat_hdr = {"Authorization": f"Bearer {await _login(client, 'pat.camp@example.com')}"}

    # 1. Location creation & duplicate prevention
    loc_resp = await client.post(
        "/api/organizer/locations",
        headers=org_a_hdr,
        json={
            "name": "Riverside Civic Hall",
            "address_line": "10 River St",
            "city": "Austin",
            "country": "USA",
            "latitude": 30.2672,
            "longitude": -97.7431,
            "venue_capacity": 300,
            "accessibility_info": "Wheelchair ramp and elevator access",
            "max_stations": 6,
        },
    )
    assert loc_resp.status_code == 201, loc_resp.text
    loc_id = loc_resp.json()["id"]

    dup_loc = await client.post(
        "/api/organizer/locations",
        headers=org_a_hdr,
        json={
            "name": "riverside civic hall",
            "address_line": "10 River St",
            "city": "AUSTIN",
            "max_stations": 4,
        },
    )
    assert dup_loc.status_code == 409

    # 2. Create Camp 1 & overlapping Camp 2 under Org A
    now = datetime.now(UTC)
    c1_start = (now + timedelta(days=2)).replace(hour=9, minute=0, second=0, microsecond=0)
    camp1 = (
        await client.post(
            "/api/organizer/camps",
            headers=org_a_hdr,
            json={
                "title": "Alpha Community Screening",
                "description": "Free BP and preventive health camp.",
                "location_id": loc_id,
                "specialties": ["Family Medicine", "Preventive Care"],
                "start_datetime": c1_start.isoformat(),
                "end_datetime": (c1_start + timedelta(hours=4)).isoformat(),
                "registration_deadline": (c1_start - timedelta(hours=2)).isoformat(),
                "contact_info": "+1-555-0144",
                "max_capacity": 50,
                "status": "UPCOMING",
            },
        )
    ).json()

    camp2_overlap = (
        await client.post(
            "/api/organizer/camps",
            headers=org_a_hdr,
            json={
                "title": "Alpha Overlapping Camp",
                "description": "Concurrent health outreach session.",
                "location_id": loc_id,
                "specialties": ["General"],
                "start_datetime": (c1_start + timedelta(hours=1)).isoformat(),
                "end_datetime": (c1_start + timedelta(hours=5)).isoformat(),
                "max_capacity": 30,
                "status": "UPCOMING",
            },
        )
    ).json()

    # 3. Doctor coordination: unverified doctor rejected, verified assigned, conflict rejected
    bad_doc = await client.post(
        f"/api/organizer/camps/{camp1['id']}/doctors",
        headers=org_a_hdr,
        json={"doctor_user_id": unver_doc["user"]["id"], "station_label": "Bay 1"},
    )
    assert bad_doc.status_code == 400

    ok_doc = await client.post(
        f"/api/organizer/camps/{camp1['id']}/doctors",
        headers=org_a_hdr,
        json={"doctor_user_id": ver_doc["user"]["id"], "station_label": "Bay 1"},
    )
    assert ok_doc.status_code == 200
    assert len(ok_doc.json()) == 1

    conflict_doc = await client.post(
        f"/api/organizer/camps/{camp2_overlap['id']}/doctors",
        headers=org_a_hdr,
        json={"doctor_user_id": ver_doc["user"]["id"], "station_label": "Bay 2"},
    )
    assert conflict_doc.status_code == 409

    # 4. Volunteer coordination: assign, update role, conflict check
    ok_vol = await client.post(
        f"/api/organizer/camps/{camp1['id']}/volunteers",
        headers=org_a_hdr,
        json={"volunteer_user_id": vol["user"]["id"], "station_role": "Intake Desk"},
    )
    assert ok_vol.status_code == 200
    assert ok_vol.json()[0]["station_role"] == "Intake Desk"

    upd_vol = await client.patch(
        f"/api/organizer/camps/{camp1['id']}/volunteers/{vol['user']['id']}",
        headers=org_a_hdr,
        json={"station_role": "Queue Lead"},
    )
    assert upd_vol.status_code == 200
    assert upd_vol.json()[0]["station_role"] == "Queue Lead"

    assert (
        await client.post(
            f"/api/organizer/camps/{camp2_overlap['id']}/volunteers",
            headers=org_a_hdr,
            json={"volunteer_user_id": vol["user"]["id"], "station_role": "Support"},
        )
    ).status_code == 409

    # 5. Patient registers, Organizer views minimized registration, marks attendance, exports CSV
    reg_res = await client.post(
        f"/api/patient/camps/{camp1['id']}/register",
        headers=pat_hdr,
        json={"notes": "Private clinical note must not appear"},
    )
    assert reg_res.status_code == 201
    reg_id = reg_res.json()["id"]

    regs = (
        await client.get(
            f"/api/organizer/registrations?camp_id={camp1['id']}", headers=org_a_hdr
        )
    ).json()
    assert regs["total"] == 1
    assert regs["items"][0]["registration_id"] == reg_id
    assert "notes" not in regs["items"][0]

    att = await client.patch(
        f"/api/organizer/attendance/{reg_id}",
        headers=org_a_hdr,
        json={"registration_status": "ATTENDED"},
    )
    assert att.status_code == 200
    assert att.json()["status"] == "ATTENDED"
    assert att.json()["marked_by_name"] == "Alpha Organizer"

    raw_reg = (
        await db_session.execute(
            select(CampRegistration).where(CampRegistration.id == UUID(reg_id))
        )
    ).scalar_one()
    assert raw_reg.attendance_marked_by == UUID(org_a["user"]["id"])

    # Duplicate attendance update -> 409
    assert (
        await client.patch(
            f"/api/organizer/attendance/{reg_id}",
            headers=org_a_hdr,
            json={"registration_status": "ATTENDED"},
        )
    ).status_code == 409

    csv_resp = await client.get(
        f"/api/organizer/camps/{camp1['id']}/registrations/export", headers=org_a_hdr
    )
    assert csv_resp.status_code == 200
    assert "Camp Patient" in csv_resp.text

    # 6. Announcements, Schedule, Analytics, Overview & Profile
    ann = await client.post(
        f"/api/organizer/camps/{camp1['id']}/announcements",
        headers=org_a_hdr,
        json={"title": "Doors Open Early", "message": "Check-in starts 08:30 AM."},
    )
    assert ann.status_code == 200

    analytics = (await client.get("/api/organizer/analytics", headers=org_a_hdr)).json()
    assert analytics["total_registrations"] == 1
    assert analytics["total_attended"] == 1
    assert analytics["attendance_rate_percent"] == 100

    ov = (await client.get("/api/organizer/overview", headers=org_a_hdr)).json()
    assert ov["total_camps"] == 2
    assert ov["assigned_doctors"] == 1
    assert ov["assigned_volunteers"] == 1

    prof = (
        await client.patch(
            "/api/organizer/profile",
            headers=org_a_hdr,
            json={
                "full_name": "Alpha Organizer",
                "organization_name": "Alpha Civic Care Foundation",
                "organization_description": "Serving Austin neighborhoods.",
                "city": "Austin",
                "contact_email": "ops@alphacare.org",
            },
        )
    ).json()
    assert prof["organization_name"] == "Alpha Civic Care Foundation"
    assert prof["approval_status"] == "APPROVED"

    # 7. Cross-Organization IDOR Isolation (Org B blocked from Org A camp/reg/attendance/analytics)
    for bad_req in (
        await client.get(f"/api/organizer/camps/{camp1['id']}", headers=org_b_hdr),
        await client.patch(
            f"/api/organizer/camps/{camp1['id']}",
            headers=org_b_hdr,
            json={"title": "Hijacked"},
        ),
        await client.get(
            f"/api/organizer/registrations?camp_id={camp1['id']}", headers=org_b_hdr
        ),
        await client.patch(
            f"/api/organizer/attendance/{reg_id}",
            headers=org_b_hdr,
            json={"registration_status": "CANCELLED"},
        ),
        await client.get(
            f"/api/organizer/analytics?camp_id={camp1['id']}", headers=org_b_hdr
        ),
    ):
        assert bad_req.status_code == 403

    audits = (
        await db_session.execute(
            select(AuthAuditLog).where(AuthAuditLog.outcome == "DENIED")
        )
    ).scalars().all()
    assert any(a.action == "ORGANIZER_IDOR_BLOCKED" for a in audits)
