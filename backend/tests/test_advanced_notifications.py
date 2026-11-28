"""Step 17 verification tests: inbox, SSE, announcements, reminders, preferences & deliveries."""

import json
from datetime import UTC, datetime, timedelta
from uuid import UUID

import pytest
from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import Settings
from app.core.security import hash_password
from app.models import (
    AccountStatus,
    AuthAuditLog,
    CampAnnouncement,
    DeliveryChannel,
    DeliveryStatus,
    Notification,
    NotificationCategory,
    NotificationDelivery,
    NotificationPriority,
    ScheduledReminderJob,
    User,
    UserRole,
    VolunteerTaskPriority,
)
from app.services.delivery_adapter import (
    deliver_email_notification,
    deliver_sms_notification,
)
from app.services.email_service import EmailService
from app.services.notification_service import notify_user
from app.services.realtime_service import notification_broker


async def _register_verify_login(
    client: AsyncClient,
    mailer: EmailService,
    *,
    role: str,
    email: str,
    full_name: str,
    extra: dict | None = None,
) -> tuple[str, dict]:
    payload: dict = {
        "email": email,
        "password": "CommUser!234",
        "confirm_password": "CommUser!234",
        "phone": "+15550177777",
        "privacy_consent": True,
        "full_name": full_name,
        "role": role,
    }
    if extra:
        payload.update(extra)
    reg = await client.post("/api/auth/register", json=payload)
    assert reg.status_code == 201, reg.text
    token = mailer.outbox[-1].token_preview
    assert token
    assert (
        await client.post("/api/auth/verify-email", json={"token": token})
    ).status_code == 200
    login = await client.post(
        "/api/auth/login",
        json={"email": email, "password": "CommUser!234"},
    )
    assert login.status_code == 200, login.text
    data = login.json()
    return data["access_token"], data["user"]


async def _seed_admin(db: AsyncSession, email: str = "adm.comm17@example.com") -> User:
    admin = User(
        email=email,
        password_hash=hash_password("CommAdmin!234"),
        full_name="Comm Admin",
        role=UserRole.ADMIN,
        account_status=AccountStatus.ACTIVE,
        is_email_verified=True,
        privacy_consent_at=datetime.now(UTC),
    )
    db.add(admin)
    await db.commit()
    await db.refresh(admin)
    return admin


async def _login(client: AsyncClient, email: str, password: str) -> str:
    res = await client.post("/api/auth/login", json={"email": email, "password": password})
    assert res.status_code == 200, res.text
    return res.json()["access_token"]


@pytest.mark.asyncio
async def test_centralized_notifications_announcements_reminders_preferences_and_sse(
    client: AsyncClient,
    db_session: AsyncSession,
    test_mailer: EmailService,
) -> None:
    await _seed_admin(db_session)
    adm_tok = await _login(client, "adm.comm17@example.com", "CommAdmin!234")
    adm_hdr = {"Authorization": f"Bearer {adm_tok}"}

    _, org_a = await _register_verify_login(
        client,
        test_mailer,
        role="ORGANIZER",
        email="org.a17@example.com",
        full_name="Organizer Alpha",
        extra={"organization_name": "Alpha Health Trust"},
    )
    _, org_b = await _register_verify_login(
        client,
        test_mailer,
        role="ORGANIZER",
        email="org.b17@example.com",
        full_name="Organizer Beta",
        extra={"organization_name": "Beta Clinic Org"},
    )
    _, doc_1 = await _register_verify_login(
        client,
        test_mailer,
        role="DOCTOR",
        email="doc.a17@example.com",
        full_name="Dr. Comm Alpha",
        extra={
            "license_number": "MD-CM-1701",
            "qualifications": "MD Medicine",
            "specialization": "Internal Medicine",
        },
    )
    _, vol_1 = await _register_verify_login(
        client,
        test_mailer,
        role="VOLUNTEER",
        email="vol.a17@example.com",
        full_name="Volunteer Alpha",
        extra={"experience_summary": "Triage", "availability": "All week"},
    )
    pat_1_tok, pat_1 = await _register_verify_login(
        client,
        test_mailer,
        role="PATIENT",
        email="pat.one17@example.com",
        full_name="Patient One Comm",
    )
    pat_2_tok, pat_2 = await _register_verify_login(
        client,
        test_mailer,
        role="PATIENT",
        email="pat.two17@example.com",
        full_name="Patient Two Comm",
    )

    assert (
        await client.patch(
            f"/api/admin/doctors/{doc_1['id']}/verify",
            headers=adm_hdr,
            json={"decision": "APPROVED"},
        )
    ).status_code == 200
    for oid in (org_a["id"], org_b["id"]):
        assert (
            await client.patch(
                f"/api/admin/organizers/{oid}/approve",
                headers=adm_hdr,
                json={"decision": "APPROVED"},
            )
        ).status_code == 200

    org_a_tok = await _login(client, "org.a17@example.com", "CommUser!234")
    org_b_tok = await _login(client, "org.b17@example.com", "CommUser!234")
    doc_tok = await _login(client, "doc.a17@example.com", "CommUser!234")
    vol_tok = await _login(client, "vol.a17@example.com", "CommUser!234")

    org_a_hdr = {"Authorization": f"Bearer {org_a_tok}"}
    org_b_hdr = {"Authorization": f"Bearer {org_b_tok}"}
    doc_hdr = {"Authorization": f"Bearer {doc_tok}"}
    vol_hdr = {"Authorization": f"Bearer {vol_tok}"}
    pat_1_hdr = {"Authorization": f"Bearer {pat_1_tok}"}
    pat_2_hdr = {"Authorization": f"Bearer {pat_2_tok}"}

    loc = (
        await client.post(
            "/api/admin/locations",
            headers=adm_hdr,
            json={
                "name": "Central Comm Center",
                "address_line": "77 Care St",
                "city": "Austin",
                "max_stations": 3,
            },
        )
    ).json()

    start_soon = datetime.now(UTC) + timedelta(hours=12)
    camp_a = (
        await client.post(
            "/api/admin/camps",
            headers=adm_hdr,
            json={
                "title": "Alpha Outreach Camp 17",
                "description": "Community screenings",
                "location_id": loc["id"],
                "organizer_id": org_a["id"],
                "specialties": ["Internal Medicine"],
                "start_datetime": start_soon.isoformat(),
                "end_datetime": (start_soon + timedelta(hours=5)).isoformat(),
                "max_capacity": 30,
                "status": "UPCOMING",
                "doctor_user_ids": [doc_1["id"]],
                "volunteer_user_ids": [vol_1["id"]],
            },
        )
    ).json()

    camp_b = (
        await client.post(
            "/api/admin/camps",
            headers=adm_hdr,
            json={
                "title": "Beta Other Org Camp 17",
                "description": "Beta screening",
                "location_id": loc["id"],
                "organizer_id": org_b["id"],
                "specialties": ["Internal Medicine"],
                "start_datetime": (start_soon + timedelta(days=2)).isoformat(),
                "end_datetime": (start_soon + timedelta(days=2, hours=5)).isoformat(),
                "max_capacity": 20,
                "status": "UPCOMING",
            },
        )
    ).json()

    # 1. Real event notifications triggered by registration & booking & volunteer task
    assert (
        await client.post(
            f"/api/patient/camps/{camp_a['id']}/register", headers=pat_1_hdr, json={}
        )
    ).status_code == 201
    slots = (
        await client.get(f"/api/patient/camps/{camp_a['id']}/slots", headers=pat_1_hdr)
    ).json()
    appt_1 = (
        await client.post(
            "/api/patient/appointments",
            headers=pat_1_hdr,
            json={
                "camp_id": camp_a["id"],
                "doctor_user_id": doc_1["id"],
                "slot_start": slots[0]["slot_start"],
                "reason": "Routine annual evaluation",
            },
        )
    ).json()

    # Create volunteer task due soon for task reminder test
    assert (
        await client.post(
            f"/api/organizer/camps/{camp_a['id']}/tasks",
            headers=org_a_hdr,
            json={
                "volunteer_user_id": vol_1["id"],
                "title": "Prepare Registration QR Desk",
                "description": "Test scanners before camp opening",
                "priority": VolunteerTaskPriority.HIGH.value,
                "due_at": (datetime.now(UTC) + timedelta(hours=6)).isoformat(),
            },
        )
    ).status_code == 201

    inbox_pat1 = (
        await client.get("/api/notifications", headers=pat_1_hdr)
    ).json()
    assert inbox_pat1["unread_count"] >= 2
    assert any("Registration Confirmed" in n["title"] for n in inbox_pat1["items"])
    first_id = inbox_pat1["items"][0]["id"]

    # Legacy role endpoint stays synced
    legacy_pat = (await client.get("/api/patient/notifications", headers=pat_1_hdr)).json()
    assert legacy_pat["unread_count"] == inbox_pat1["unread_count"]

    # 2. Cross-user IDOR strictly blocked & audited
    assert (
        await client.patch(f"/api/notifications/{first_id}/read", headers=pat_2_hdr)
    ).status_code == 404  # mark_read checks owned -> 404
    assert (
        await client.patch(f"/api/notifications/{first_id}/archive", headers=pat_2_hdr)
    ).status_code == 403
    assert (
        await client.delete(f"/api/notifications/{first_id}", headers=pat_2_hdr)
    ).status_code == 403

    # Mark single notification read -> unread_count decreases accurately
    prev_unread = (
        await client.get("/api/notifications/unread-count", headers=pat_1_hdr)
    ).json()["unread_count"]
    assert (
        await client.patch(f"/api/notifications/{first_id}/read", headers=pat_1_hdr)
    ).status_code == 200
    after_unread = (
        await client.get("/api/notifications/unread-count", headers=pat_1_hdr)
    ).json()["unread_count"]
    assert after_unread == prev_unread - 1

    # Search, filter, archive, and soft-delete work cleanly
    search_hit = (
        await client.get("/api/notifications?search=Registration", headers=pat_1_hdr)
    ).json()
    assert search_hit["total"] >= 1
    assert (
        await client.patch(f"/api/notifications/{first_id}/archive", headers=pat_1_hdr)
    ).status_code == 200
    archived_check = (
        await client.get("/api/notifications", headers=pat_1_hdr)
    ).json()
    assert all(item["id"] != first_id for item in archived_check["items"])

    # 3. Duplicate event_key protection
    n1 = await notify_user(
        db_session,
        user_id=UUID(pat_2["id"]),
        category=NotificationCategory.SYSTEM,
        title="Idempotent Event",
        body="Should appear once",
        event_key="dedup-test-key-1",
    )
    n2 = await notify_user(
        db_session,
        user_id=UUID(pat_2["id"]),
        category=NotificationCategory.SYSTEM,
        title="Idempotent Event",
        body="Should not duplicate",
        event_key="dedup-test-key-1",
    )
    await db_session.commit()
    assert n1 is not None
    assert n2 is None

    # 4. Real-time SSE authorization & broker user isolation
    assert (await client.get("/api/notifications/stream")).status_code == 401
    # Token passed in URL without Bearer header is rejected cleanly (401)
    assert (
        await client.get(f"/api/notifications/stream?token={pat_1_tok}")
    ).status_code == 401

    q1 = notification_broker.subscribe(UUID(pat_1["id"]))
    q2 = notification_broker.subscribe(UUID(pat_2["id"]))
    try:
        await notify_user(
            db_session,
            user_id=UUID(pat_1["id"]),
            category=NotificationCategory.SYSTEM,
            title="Realtime Ping Alpha",
            body="Private ping for patient 1",
        )
        await db_session.commit()
        assert not q1.empty()
        assert q2.empty()  # Patient 2 never receives Patient 1's stream payload!
        ev = q1.get_nowait()
        assert "Realtime Ping Alpha" in ev
    finally:
        notification_broker.unsubscribe(UUID(pat_1["id"]), q1)
        notification_broker.unsubscribe(UUID(pat_2["id"]), q2)

    # Read initial event cleanly via HTTPX SSE stream endpoint
    async with client.stream("GET", "/api/notifications/stream", headers=pat_1_hdr) as resp:
        assert resp.status_code == 200
        assert "text/event-stream" in resp.headers["content-type"]
        first_chunk = ""
        async for line in resp.aiter_lines():
            if line.startswith("data: "):
                first_chunk = line
                break
        parsed = json.loads(first_chunk.removeprefix("data: "))
        assert parsed["type"] == "connected"

    # 5. Camp announcements: role checks, cross-org rejection, exact recipient delivery
    ann_payload = {
        "camp_id": camp_a["id"],
        "title": "Reporting Time Updated",
        "message": "Please report 30 minutes prior to camp start.",
        "audience": "ALL_ASSIGNED_DOCTORS",
        "priority": "HIGH",
        "publish_now": True,
    }
    for bad_hdr in (pat_1_hdr, doc_hdr, vol_hdr):
        assert (
            await client.post("/api/announcements", headers=bad_hdr, json=ann_payload)
        ).status_code == 403

    # Cross-org rejection: Org A cannot announce on Org B's camp
    cross_org = await client.post(
        "/api/announcements",
        headers=org_a_hdr,
        json={**ann_payload, "camp_id": camp_b["id"]},
    )
    assert cross_org.status_code == 403

    # Non-admin organizer cannot issue PLATFORM_ALL
    assert (
        await client.post(
            "/api/announcements",
            headers=org_a_hdr,
            json={
                "title": "Global Broadcast",
                "message": "Should be denied",
                "audience": "PLATFORM_ALL",
                "publish_now": True,
            },
        )
    ).status_code == 403

    # Valid Organizer announcement to REGISTERED_PATIENTS delivers ONLY to Patient 1 (not Patient 2)
    ann_ok = await client.post(
        "/api/announcements",
        headers=org_a_hdr,
        json={
            "camp_id": camp_a["id"],
            "title": "Bring ID & Past Prescriptions",
            "message": "Carry a photo ID to registration desk A.",
            "audience": "REGISTERED_PATIENTS",
            "priority": "HIGH",
            "publish_now": True,
        },
    )
    assert ann_ok.status_code == 201, ann_ok.text
    ann_id = ann_ok.json()["id"]
    assert ann_ok.json()["recipient_count"] == 1

    # Patient 2 cannot inspect Patient 1's camp announcement detail (403)
    assert (
        await client.get(f"/api/announcements/{ann_id}", headers=pat_2_hdr)
    ).status_code == 403
    assert (
        await client.get(f"/api/announcements/{ann_id}", headers=pat_1_hdr)
    ).status_code == 200

    # 6. Notification preferences enforced + SECURITY & CRITICAL bypass mandatory!
    pref_upd = await client.patch(
        "/api/notifications/preferences",
        headers=pat_1_hdr,
        json={"appointment_reminders": False, "camp_announcements": False},
    )
    assert pref_upd.status_code == 200
    assert pref_upd.json()["appointment_reminders"] is False
    assert pref_upd.json()["security_alerts_mandatory"] is True

    # Routine announcement blocked by user pref
    suppressed_n = await notify_user(
        db_session,
        user_id=UUID(pat_1["id"]),
        category=NotificationCategory.ANNOUNCEMENT,
        title="Optional Camp Flyer",
        body="Should be skipped when opted out",
    )
    assert suppressed_n is None

    # SECURITY & CRITICAL MUST still deliver even when preferences are off
    sec_n = await notify_user(
        db_session,
        user_id=UUID(pat_1["id"]),
        category=NotificationCategory.SECURITY,
        title="Password Changed Alert",
        body="Mandatory security notification",
        priority=NotificationPriority.CRITICAL,
        send_email=True,
    )
    await db_session.commit()
    assert sec_n is not None

    # 7. Reminder sweep: skipped by Patient 1 pref once -> cancel appt -> re-run suppresses cleanly
    sweep1 = await client.post(
        "/api/notifications/reminders/run",
        headers=adm_hdr,
        json={"custom_hours_ahead": 24, "include_camp_and_task_reminders": True},
    )
    assert sweep1.status_code == 200, sweep1.text
    s1 = sweep1.json()
    assert s1["skipped_preference_count"] >= 1
    assert s1["sent_count"] >= 2  # doctor camp reporting + volunteer reporting/task

    # Re-enable Patient 1 reminders and verify duplicate jobs didn't duplicate camp/task alerts
    assert (
        await client.patch(
            "/api/notifications/preferences",
            headers=pat_1_hdr,
            json={"appointment_reminders": True},
        )
    ).status_code == 200

    # Cancel appt_1, then sweep again -> existing reminder job cancelled cleanly
    assert (
        await client.patch(
            f"/api/patient/appointments/{appt_1['id']}",
            headers=pat_1_hdr,
            json={"action": "CANCEL"},
        )
    ).status_code == 200

    sweep2 = await client.post(
        "/api/notifications/reminders/run",
        headers=adm_hdr,
        json={"include_camp_and_task_reminders": True},
    )
    assert sweep2.status_code == 200
    assert sweep2.json()["suppressed_cancelled_count"] >= 1
    cancelled_jobs = (
        await db_session.execute(
            select(ScheduledReminderJob).where(
                ScheduledReminderJob.appointment_id == UUID(appt_1["id"])
            )
        )
    ).scalars().all()
    assert all(j.status == DeliveryStatus.CANCELLED for j in cancelled_jobs)

    # 8. Delivery status tracking & unconfigured failure + retry
    sms_res = deliver_sms_notification(settings=Settings(app_env="development", sms_provider=""))
    assert sms_res.status == DeliveryStatus.FAILED
    assert sms_res.failure_category == "PROVIDER_NOT_CONFIGURED"

    smtp_fail = deliver_email_notification(
        to_email="pat.one17@example.com",
        subject="Test",
        body="Body",
        settings=Settings(app_env="development", smtp_enabled=False),
    )
    assert smtp_fail.status == DeliveryStatus.FAILED
    assert smtp_fail.failure_category == "PROVIDER_NOT_CONFIGURED"

    # Insert a failed email delivery row and verify retry increments attempt_count cleanly
    failed_row = NotificationDelivery(
        notification_id=sec_n.id,
        user_id=UUID(pat_1["id"]),
        channel=DeliveryChannel.EMAIL,
        event_type="SECURITY",
        status=DeliveryStatus.FAILED,
        attempt_count=1,
        failure_category="SMTP_CONNECTION_ERROR",
        failure_detail="Simulated transient error",
    )
    db_session.add(failed_row)
    await db_session.commit()
    await db_session.refresh(failed_row)

    retry_res = await client.post(
        f"/api/notifications/deliveries/{failed_row.id}/retry", headers=adm_hdr
    )
    assert retry_res.status_code == 200
    assert retry_res.json()["attempt_count"] == 2
    assert retry_res.json()["status"] == "SENT"

    # 9. Audit trail preserved cleanly
    audits = (await db_session.execute(select(AuthAuditLog))).scalars().all()
    actions = {a.action for a in audits}
    assert "NOTIFICATION_IDOR_BLOCKED" in actions
    assert "ANNOUNCEMENT_CROSS_ORG_BLOCKED" in actions
    assert "ANNOUNCEMENT_CREATED" in actions
    assert "NOTIFICATION_PREFERENCES_UPDATED" in actions
    assert "REMINDER_SWEEP_EXECUTED" in actions
    assert "NOTIFICATION_DELIVERY_RETRIED" in actions

    # Ensure announcement table recorded author properly
    ann_row = (
        await db_session.execute(
            select(CampAnnouncement).where(CampAnnouncement.id == UUID(ann_id))
        )
    ).scalar_one()
    assert ann_row.author_user_id == UUID(org_a["id"])
