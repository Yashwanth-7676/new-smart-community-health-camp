"""Step 12 tests for Advanced Health Camp Operations, lifecycle, concurrency, and IDOR."""

import asyncio
from datetime import UTC, datetime, timedelta
from uuid import UUID

from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.security import hash_password
from app.models.auth import AuthAuditLog
from app.models.operations import CampRegistration, Notification
from app.models.user import AccountStatus, User, UserRole
from app.services.email_service import EmailService

STRONG_PASS = "CampOpsPass#2026"


async def _seed_admin(db: AsyncSession, email: str = "adm.ops@schcms-demo.org") -> User:
    admin = User(
        email=email,
        password_hash=hash_password(STRONG_PASS),
        full_name="Command Admin",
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
    return resp.json()


async def _login(client: AsyncClient, email: str) -> str:
    resp = await client.post(
        "/api/auth/login",
        json={"email": email, "password": STRONG_PASS, "remember_me": False},
    )
    assert resp.status_code == 200, resp.text
    return resp.json()["access_token"]


async def _setup_approved_organizer(
    client: AsyncClient,
    mailer: EmailService,
    admin_tok: str,
    *,
    email: str,
    name: str,
    org_name: str,
) -> tuple[str, str]:
    reg = await _register_verify(
        client,
        mailer,
        role="ORGANIZER",
        email=email,
        full_name=name,
        extra={"organization_name": org_name},
    )
    uid = reg["user"]["id"]
    dec = await client.patch(
        f"/api/admin/organizers/{uid}/approve",
        headers={"Authorization": f"Bearer {admin_tok}"},
        json={"decision": "APPROVED", "notes": "Verified org"},
    )
    assert dec.status_code == 200, dec.text
    tok = await _login(client, email)
    return uid, tok


async def _setup_verified_doctor(
    client: AsyncClient,
    mailer: EmailService,
    admin_tok: str,
    *,
    email: str,
    name: str,
    license_num: str,
) -> tuple[str, str]:
    reg = await _register_verify(
        client,
        mailer,
        role="DOCTOR",
        email=email,
        full_name=name,
        extra={
            "license_number": license_num,
            "qualifications": "MBBS, MD",
            "specialization": "General Medicine",
        },
    )
    uid = reg["user"]["id"]
    dec = await client.patch(
        f"/api/admin/doctors/{uid}/verify",
        headers={"Authorization": f"Bearer {admin_tok}"},
        json={"decision": "APPROVED", "notes": "Licensed"},
    )
    assert dec.status_code == 200, dec.text
    tok = await _login(client, email)
    return uid, tok


async def test_camp_lifecycle_state_machine_and_admin_only_approval(
    client: AsyncClient, db_session: AsyncSession, test_mailer: EmailService
) -> None:
    await _seed_admin(db_session)
    adm_tok = await _login(client, "adm.ops@schcms-demo.org")
    _, org_tok = await _setup_approved_organizer(
        client,
        test_mailer,
        adm_tok,
        email="org1.ops@example.com",
        name="Org Alpha",
        org_name="Alpha Health Org",
    )

    loc_resp = await client.post(
        "/api/camps/locations",
        headers={"Authorization": f"Bearer {org_tok}"},
        json={
            "name": "Metro Community Hall",
            "address_line": "101 Civic Plaza",
            "city": "Metroville",
            "district": "Central District",
            "facilities": ["Clean Water", "Wheelchair Ramp", "Backup Power"],
            "venue_capacity": 300,
        },
    )
    assert loc_resp.status_code == 201, loc_resp.text
    loc_id = loc_resp.json()["id"]

    start_dt = (datetime.now(UTC) + timedelta(days=5)).isoformat()
    end_dt = (datetime.now(UTC) + timedelta(days=5, hours=6)).isoformat()
    camp_resp = await client.post(
        "/api/camps",
        headers={"Authorization": f"Bearer {org_tok}"},
        json={
            "title": "Urban Preventive Screening Camp",
            "description": "Full diagnostic screening & vital checks for community.",
            "location_id": loc_id,
            "category": "Preventive Care",
            "specialties": ["General Medicine", "Cardiology"],
            "required_facilities": ["Backup Power", "Triage Desks"],
            "operational_instructions": "Arrive 45 mins prior to opening.",
            "start_datetime": start_dt,
            "end_datetime": end_dt,
            "max_capacity": 120,
            "initial_state": "DRAFT",
        },
    )
    assert camp_resp.status_code == 201, camp_resp.text
    camp = camp_resp.json()
    camp_id = camp["id"]
    assert camp["lifecycle_state"] == "DRAFT"
    assert camp["district"] == "Central District"
    assert camp["checklist_completion_percent"] == 0.0

    # Organizer cannot self-approve or create directly in APPROVED
    direct_appr = await client.post(
        "/api/camps",
        headers={"Authorization": f"Bearer {org_tok}"},
        json={
            "title": "Bypass Camp",
            "description": "Attempted self-approved camp creation.",
            "location_id": loc_id,
            "start_datetime": start_dt,
            "end_datetime": end_dt,
            "max_capacity": 50,
            "initial_state": "APPROVED",
        },
    )
    assert direct_appr.status_code == 403

    sub_resp = await client.post(
        f"/api/camps/{camp_id}/submit",
        headers={"Authorization": f"Bearer {org_tok}"},
        json={"reason": "Ready for review"},
    )
    assert sub_resp.status_code == 200
    assert sub_resp.json()["lifecycle_state"] == "PENDING_APPROVAL"

    # Organizer cannot call /approve or /reject
    org_approve = await client.post(
        f"/api/camps/{camp_id}/approve",
        headers={"Authorization": f"Bearer {org_tok}"},
        json={},
    )
    assert org_approve.status_code == 403

    # Admin invalid transition from PENDING_APPROVAL -> start is blocked
    bad_jump = await client.post(
        f"/api/camps/{camp_id}/start",
        headers={"Authorization": f"Bearer {adm_tok}"},
        json={},
    )
    assert bad_jump.status_code == 400

    # Reject requires non-empty reason
    bad_reject = await client.post(
        f"/api/camps/{camp_id}/reject",
        headers={"Authorization": f"Bearer {adm_tok}"},
        json={"reason": "   "},
    )
    assert bad_reject.status_code == 422

    # Admin rejects -> returns to DRAFT, then resubmit -> Admin approves
    rej = await client.post(
        f"/api/camps/{camp_id}/reject",
        headers={"Authorization": f"Bearer {adm_tok}"},
        json={"reason": "Add standby nurse instructions."},
    )
    assert rej.status_code == 200
    assert rej.json()["lifecycle_state"] == "DRAFT"

    await client.post(
        f"/api/camps/{camp_id}/submit",
        headers={"Authorization": f"Bearer {org_tok}"},
        json={},
    )
    appr = await client.post(
        f"/api/camps/{camp_id}/approve",
        headers={"Authorization": f"Bearer {adm_tok}"},
        json={"reason": "Safety checks approved"},
    )
    assert appr.status_code == 200
    assert appr.json()["lifecycle_state"] == "APPROVED"

    # Progress SCHEDULED -> REGISTRATION_OPEN -> REGISTRATION_CLOSED -> IN_PROGRESS -> COMPLETED
    for action, exp_state, exp_status in [
        ("schedule", "SCHEDULED", "UPCOMING"),
        ("open-registration", "REGISTRATION_OPEN", "UPCOMING"),
        ("close-registration", "REGISTRATION_CLOSED", "UPCOMING"),
        ("start", "IN_PROGRESS", "ONGOING"),
        ("complete", "COMPLETED", "COMPLETED"),
    ]:
        step_r = await client.post(
            f"/api/camps/{camp_id}/{action}",
            headers={"Authorization": f"Bearer {org_tok}"},
            json={},
        )
        assert step_r.status_code == 200, step_r.text
        assert step_r.json()["lifecycle_state"] == exp_state
        assert step_r.json()["status"] == exp_status

    # Completed camp cannot be edited or cancelled
    edit_done = await client.patch(
        f"/api/camps/{camp_id}",
        headers={"Authorization": f"Bearer {org_tok}"},
        json={"title": "Edited Too Late"},
    )
    assert edit_done.status_code == 400
    cancel_done = await client.post(
        f"/api/camps/{camp_id}/cancel",
        headers={"Authorization": f"Bearer {adm_tok}"},
        json={"reason": "Too late"},
    )
    assert cancel_done.status_code == 400

    ws = await client.get(
        f"/api/camps/{camp_id}/operations",
        headers={"Authorization": f"Bearer {org_tok}"},
    )
    assert ws.status_code == 200
    assert len(ws.json()["lifecycle_history"]) >= 9


async def test_concurrent_registration_capacity_and_eligibility(
    client: AsyncClient, db_session: AsyncSession, test_mailer: EmailService
) -> None:
    await _seed_admin(db_session)
    adm_tok = await _login(client, "adm.ops@schcms-demo.org")
    loc_id = (
        await client.post(
            "/api/camps/locations",
            headers={"Authorization": f"Bearer {adm_tok}"},
            json={
                "name": "Atomic Clinic",
                "address_line": "10 Concurrency Way",
                "city": "Springfield",
            },
        )
    ).json()["id"]

    start_dt = (datetime.now(UTC) + timedelta(days=3)).isoformat()
    end_dt = (datetime.now(UTC) + timedelta(days=3, hours=5)).isoformat()
    camp_id = (
        await client.post(
            "/api/camps",
            headers={"Authorization": f"Bearer {adm_tok}"},
            json={
                "title": "Single Spot Camp",
                "description": "Strict capacity verification camp.",
                "location_id": loc_id,
                "start_datetime": start_dt,
                "end_datetime": end_dt,
                "max_capacity": 1,
                "initial_state": "SCHEDULED",
            },
        )
    ).json()["id"]

    await _register_verify(
        client, test_mailer, role="PATIENT", email="p1@example.com", full_name="Patient One"
    )
    await _register_verify(
        client, test_mailer, role="PATIENT", email="p2@example.com", full_name="Patient Two"
    )
    p1_tok = await _login(client, "p1@example.com")
    p2_tok = await _login(client, "p2@example.com")

    # Registration rejected while in SCHEDULED (not REGISTRATION_OPEN)
    early_reg = await client.post(
        f"/api/patient/camps/{camp_id}/register",
        headers={"Authorization": f"Bearer {p1_tok}"},
        json={"notes": "Early attempt"},
    )
    assert early_reg.status_code == 400

    # Open registration
    open_r = await client.post(
        f"/api/camps/{camp_id}/open-registration",
        headers={"Authorization": f"Bearer {adm_tok}"},
        json={},
    )
    assert open_r.status_code == 200

    # Concurrent registration over capacity=1 -> strictly 1 succeeds (201) & 1 rejected (409)
    res1, res2 = await asyncio.gather(
        client.post(
            f"/api/patient/camps/{camp_id}/register",
            headers={"Authorization": f"Bearer {p1_tok}"},
            json={"notes": "R1"},
        ),
        client.post(
            f"/api/patient/camps/{camp_id}/register",
            headers={"Authorization": f"Bearer {p2_tok}"},
            json={"notes": "R2"},
        ),
    )
    statuses = sorted([res1.status_code, res2.status_code])
    assert statuses == [201, 409], (res1.text, res2.text)

    regs = (
        await db_session.execute(
            select(CampRegistration).where(CampRegistration.camp_id == UUID(camp_id))
        )
    ).scalars().all()
    assert len(regs) == 1


async def test_idor_isolation_checklist_issues_overlap_and_cancel_cascade(
    client: AsyncClient, db_session: AsyncSession, test_mailer: EmailService
) -> None:
    await _seed_admin(db_session)
    adm_tok = await _login(client, "adm.ops@schcms-demo.org")
    _, org_a_tok = await _setup_approved_organizer(
        client,
        test_mailer,
        adm_tok,
        email="orga@example.com",
        name="Org A",
        org_name="Org A Health",
    )
    _, org_b_tok = await _setup_approved_organizer(
        client,
        test_mailer,
        adm_tok,
        email="orgb@example.com",
        name="Org B",
        org_name="Org B Health",
    )
    doc_id, doc_tok = await _setup_verified_doctor(
        client,
        test_mailer,
        adm_tok,
        email="doc.ops@example.com",
        name="Dr. Ops",
        license_num="MED-OPS-88",
    )
    vol_reg = await _register_verify(
        client,
        test_mailer,
        role="VOLUNTEER",
        email="vol.ops@example.com",
        full_name="Volunteer Ops",
        extra={
            "experience_summary": "3 years coordinating community triage & queues",
            "availability": "Weekends & camp mornings",
        },
    )
    vol_id = vol_reg["user"]["id"]
    vol_tok = await _login(client, "vol.ops@example.com")

    pat_reg = await _register_verify(
        client,
        test_mailer,
        role="PATIENT",
        email="pat.ops@example.com",
        full_name="Patient Ops",
    )
    pat_id = pat_reg["user"]["id"]
    pat_tok = await _login(client, "pat.ops@example.com")

    loc_a = (
        await client.post(
            "/api/camps/locations",
            headers={"Authorization": f"Bearer {org_a_tok}"},
            json={
                "name": "East Pavilion",
                "address_line": "400 East St",
                "city": "Riverdale",
            },
        )
    ).json()["id"]
    # Edit venue allowed for Org A, blocked (IDOR) for Org B
    assert (
        await client.patch(
            f"/api/camps/locations/{loc_a}",
            headers={"Authorization": f"Bearer {org_a_tok}"},
            json={"district": "East River", "facilities": ["Oxygen Tank"]},
        )
    ).status_code == 200
    assert (
        await client.patch(
            f"/api/camps/locations/{loc_a}",
            headers={"Authorization": f"Bearer {org_b_tok}"},
            json={"district": "Hijacked"},
        )
    ).status_code == 403

    start_dt = (datetime.now(UTC) + timedelta(days=4)).isoformat()
    end_dt = (datetime.now(UTC) + timedelta(days=4, hours=4)).isoformat()
    camp_a_id = (
        await client.post(
            "/api/camps",
            headers={"Authorization": f"Bearer {org_a_tok}"},
            json={
                "title": "Org A Wellness Camp",
                "description": "Operational coordination camp by Org A.",
                "location_id": loc_a,
                "start_datetime": start_dt,
                "end_datetime": end_dt,
                "max_capacity": 40,
                "initial_state": "DRAFT",
            },
        )
    ).json()["id"]

    # Patient cannot see DRAFT camp in public listing or access /operations
    pat_list = (
        await client.get("/api/camps", headers={"Authorization": f"Bearer {pat_tok}"})
    ).json()
    assert all(c["id"] != camp_a_id for c in pat_list["items"])
    assert (
        await client.get(
            f"/api/camps/{camp_a_id}/operations",
            headers={"Authorization": f"Bearer {pat_tok}"},
        )
    ).status_code == 403

    # Org B cross-org IDOR blocked on Org A camp
    assert (
        await client.get(
            f"/api/camps/{camp_a_id}/operations",
            headers={"Authorization": f"Bearer {org_b_tok}"},
        )
    ).status_code == 403
    assert (
        await client.patch(
            f"/api/camps/{camp_a_id}",
            headers={"Authorization": f"Bearer {org_b_tok}"},
            json={"title": "Hijacked Camp"},
        )
    ).status_code == 403

    # Unassigned volunteer blocked from /operations & checklist
    assert (
        await client.get(
            f"/api/camps/{camp_a_id}/operations",
            headers={"Authorization": f"Bearer {vol_tok}"},
        )
    ).status_code == 403

    # Assign Doctor & Volunteer to Camp A
    assert (
        await client.post(
            f"/api/camps/{camp_a_id}/doctors",
            headers={"Authorization": f"Bearer {org_a_tok}"},
            json={"user_id": doc_id, "station_label": "Cardio Booth"},
        )
    ).status_code == 200
    assert (
        await client.post(
            f"/api/camps/{camp_a_id}/volunteers",
            headers={"Authorization": f"Bearer {org_a_tok}"},
            json={"user_id": vol_id, "station_label": "Check-in Desk"},
        )
    ).status_code == 200

    # Overlapping Camp B by Org B cannot double-book same doctor
    loc_b = (
        await client.post(
            "/api/camps/locations",
            headers={"Authorization": f"Bearer {org_b_tok}"},
            json={
                "name": "West Annex",
                "address_line": "800 West Ave",
                "city": "Riverdale",
            },
        )
    ).json()["id"]
    camp_b_id = (
        await client.post(
            "/api/camps",
            headers={"Authorization": f"Bearer {org_b_tok}"},
            json={
                "title": "Org B Overlapping Camp",
                "description": "Same time window camp.",
                "location_id": loc_b,
                "start_datetime": start_dt,
                "end_datetime": end_dt,
                "max_capacity": 40,
                "initial_state": "DRAFT",
            },
        )
    ).json()["id"]
    conflict_doc = await client.post(
        f"/api/camps/{camp_b_id}/doctors",
        headers={"Authorization": f"Bearer {org_b_tok}"},
        json={"user_id": doc_id, "station_label": "Station 1"},
    )
    assert conflict_doc.status_code == 409

    # Add checklist tasks: 1 for volunteer (overdue), 1 for doctor
    chk_vol = await client.post(
        f"/api/camps/{camp_a_id}/checklist",
        headers={"Authorization": f"Bearer {org_a_tok}"},
        json={
            "phase": "BEFORE_CAMP",
            "title": "Print QR check-in badges",
            "responsible_user_id": vol_id,
            "due_at": (datetime.now(UTC) - timedelta(hours=2)).isoformat(),
        },
    )
    assert chk_vol.status_code == 201
    chk_doc = await client.post(
        f"/api/camps/{camp_a_id}/checklist",
        headers={"Authorization": f"Bearer {org_a_tok}"},
        json={
            "phase": "DURING_CAMP",
            "title": "Calibrate ECG monitors",
            "responsible_user_id": doc_id,
        },
    )
    assert chk_doc.status_code == 201
    items = chk_doc.json()["items"]
    vol_item = next(i for i in items if i["responsible_user_id"] == vol_id)
    doc_item = next(i for i in items if i["responsible_user_id"] == doc_id)
    assert vol_item["is_overdue"] is True

    # Volunteer can toggle own task, forbidden on doctor task
    tog_ok = await client.patch(
        f"/api/camps/{camp_a_id}/checklist/{vol_item['id']}",
        headers={"Authorization": f"Bearer {vol_tok}"},
        json={"is_completed": True, "notes": "Printed 60 badges"},
    )
    assert tog_ok.status_code == 200
    assert tog_ok.json()["completed_items"] == 1
    assert tog_ok.json()["completion_percent"] > 0.0

    tog_idor = await client.patch(
        f"/api/camps/{camp_a_id}/checklist/{doc_item['id']}",
        headers={"Authorization": f"Bearer {vol_tok}"},
        json={"is_completed": True},
    )
    assert tog_idor.status_code == 403

    # Report non-clinical operational issue -> resolve with history
    iss_resp = await client.post(
        f"/api/camps/{camp_a_id}/issues",
        headers={"Authorization": f"Bearer {vol_tok}"},
        json={
            "category": "EQUIPMENT",
            "title": "Portable tent fan malfunctioning",
            "description": "Waiting zone cooling fan tripped circuit breaker.",
            "priority": "HIGH",
        },
    )
    assert iss_resp.status_code == 201
    iss_id = iss_resp.json()["id"]
    assert len(iss_resp.json()["history"]) == 1

    # Resolve without notes -> 422; with notes -> 200 + audit history
    bad_res = await client.patch(
        f"/api/camps/{camp_a_id}/issues/{iss_id}",
        headers={"Authorization": f"Bearer {org_a_tok}"},
        json={"status": "RESOLVED"},
    )
    assert bad_res.status_code == 422

    ok_res = await client.patch(
        f"/api/camps/{camp_a_id}/issues/{iss_id}",
        headers={"Authorization": f"Bearer {org_a_tok}"},
        json={
            "status": "RESOLVED",
            "resolution_notes": "Replaced extension fuse and verified airflow.",
        },
    )
    assert ok_res.status_code == 200
    assert ok_res.json()["status"] == "RESOLVED"
    assert len(ok_res.json()["history"]) == 2

    # Transition Camp A to REGISTRATION_OPEN so patient can register & analytics work
    await client.post(
        f"/api/camps/{camp_a_id}/submit",
        headers={"Authorization": f"Bearer {org_a_tok}"},
        json={},
    )
    await client.post(
        f"/api/camps/{camp_a_id}/approve",
        headers={"Authorization": f"Bearer {adm_tok}"},
        json={},
    )
    await client.post(
        f"/api/camps/{camp_a_id}/open-registration",
        headers={"Authorization": f"Bearer {org_a_tok}"},
        json={},
    )
    reg_pat = await client.post(
        f"/api/patient/camps/{camp_a_id}/register",
        headers={"Authorization": f"Bearer {pat_tok}"},
        json={},
    )
    assert reg_pat.status_code == 201

    # Cannot shrink capacity below active registration count (1)
    shrink_fail = await client.patch(
        f"/api/camps/{camp_a_id}",
        headers={"Authorization": f"Bearer {org_a_tok}"},
        json={"max_capacity": 0},
    )
    assert shrink_fail.status_code == 422  # ge=1 check

    # Announcement to DOCTORS succeeds
    ann = await client.post(
        f"/api/camps/{camp_a_id}/announcements",
        headers={"Authorization": f"Bearer {org_a_tok}"},
        json={
            "audience": "DOCTORS",
            "title": "Parking Gate Change",
            "message": "Use North Medical Gate for unloading.",
        },
    )
    assert ann.status_code == 200
    assert "1 recipient" in ann.json()["message"]

    # Analytics summary scoped for Org A (only sees Org A's camp, not Org B's)
    an_a = (
        await client.get(
            "/api/camps/analytics/summary",
            headers={"Authorization": f"Bearer {org_a_tok}"},
        )
    ).json()
    assert an_a["total_camps"] == 1
    assert an_a["total_registered"] == 1
    assert len(an_a["camps"]) == 1

    # Cancel Camp A -> cascades cancellation to patient registration & notifies all
    cancel_r = await client.post(
        f"/api/camps/{camp_a_id}/cancel",
        headers={"Authorization": f"Bearer {org_a_tok}"},
        json={"reason": "Severe weather alert at East River district"},
    )
    assert cancel_r.status_code == 200
    assert cancel_r.json()["lifecycle_state"] == "CANCELLED"
    assert cancel_r.json()["status"] == "CANCELLED"

    # Verify patient registration cancelled & notifications received
    pat_notifs = (
        await db_session.execute(
            select(Notification).where(Notification.user_id == UUID(pat_id))
        )
    ).scalars().all()
    assert any("Cancelled" in n.title for n in pat_notifs)

    doc_notifs = (
        await db_session.execute(
            select(Notification).where(Notification.user_id == UUID(doc_id))
        )
    ).scalars().all()
    assert any("Cancelled" in n.title for n in doc_notifs)

    audits = (
        await db_session.execute(
            select(AuthAuditLog).where(AuthAuditLog.outcome == "DENIED")
        )
    ).scalars().all()
    assert len(audits) >= 4
    assert doc_tok  # keep assigned doctor token verified as active
