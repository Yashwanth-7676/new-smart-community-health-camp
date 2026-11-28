"""Step 14 tests for Advanced Appointment Scheduling, Availability, Concurrency & Waitlist."""

import asyncio
from datetime import UTC, datetime, timedelta
from uuid import UUID

from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.security import hash_password
from app.models.operations import Appointment, Notification, PlatformSetting
from app.models.user import AccountStatus, User, UserRole
from app.services.email_service import EmailService

STRONG_PASS = "SchedPass#2026"


async def _seed_admin(db: AsyncSession, email: str = "adm.sched@schcms-demo.org") -> User:
    admin = User(
        email=email,
        password_hash=hash_password(STRONG_PASS),
        full_name="Schedule Admin",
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


async def _setup_scheduling_fixture(
    client: AsyncClient, db: AsyncSession, mailer: EmailService
) -> dict:
    await _seed_admin(db)
    adm_tok = await _login(client, "adm.sched@schcms-demo.org")

    org = await _register_verify(
        client,
        mailer,
        role="ORGANIZER",
        email="org.sched@example.com",
        full_name="Sched Org",
        extra={"organization_name": "Sched Health Network"},
    )
    await client.patch(
        f"/api/admin/organizers/{org['user']['id']}/approve",
        headers={"Authorization": f"Bearer {adm_tok}"},
        json={"decision": "APPROVED"},
    )
    org_tok = await _login(client, "org.sched@example.com")

    doc1 = await _register_verify(
        client,
        mailer,
        role="DOCTOR",
        email="doc1.sched@example.com",
        full_name="Dr. Elena Vance",
        extra={
            "license_number": "LIC-S1",
            "qualifications": "MD",
            "specialization": "Cardiology",
        },
    )
    await client.patch(
        f"/api/admin/doctors/{doc1['user']['id']}/verify",
        headers={"Authorization": f"Bearer {adm_tok}"},
        json={"decision": "APPROVED"},
    )
    doc2 = await _register_verify(
        client,
        mailer,
        role="DOCTOR",
        email="doc2.sched@example.com",
        full_name="Dr. Marcus Reed",
        extra={
            "license_number": "LIC-S2",
            "qualifications": "MBBS",
            "specialization": "Pediatrics",
        },
    )
    await client.patch(
        f"/api/admin/doctors/{doc2['user']['id']}/verify",
        headers={"Authorization": f"Bearer {adm_tok}"},
        json={"decision": "APPROVED"},
    )
    unver_doc = await _register_verify(
        client,
        mailer,
        role="DOCTOR",
        email="doc.unver@example.com",
        full_name="Dr. Unverified",
        extra={
            "license_number": "LIC-U1",
            "qualifications": "MBBS",
            "specialization": "Dermatology",
        },
    )

    pat1 = await _register_verify(
        client, mailer, role="PATIENT", email="p1.sched@example.com", full_name="Pat Alpha"
    )
    pat2 = await _register_verify(
        client, mailer, role="PATIENT", email="p2.sched@example.com", full_name="Pat Beta"
    )
    pat3 = await _register_verify(
        client, mailer, role="PATIENT", email="p3.sched@example.com", full_name="Pat Gamma"
    )

    loc_id = (
        await client.post(
            "/api/camps/locations",
            headers={"Authorization": f"Bearer {org_tok}"},
            json={
                "name": "Scheduling Pavilion",
                "address_line": "700 Clock St",
                "city": "Metroville",
            },
        )
    ).json()["id"]

    # Pick a fixed future camp covering two days (08:00..18:00 UTC)
    day1 = (datetime.now(UTC) + timedelta(days=3)).replace(
        hour=8, minute=0, second=0, microsecond=0
    )
    day2 = (day1 + timedelta(days=1)).replace(hour=18, minute=0, second=0, microsecond=0)
    other_day1 = (datetime.now(UTC) + timedelta(days=10)).replace(
        hour=8, minute=0, second=0, microsecond=0
    )
    other_day2 = (other_day1 + timedelta(days=1)).replace(
        hour=18, minute=0, second=0, microsecond=0
    )
    camp1_id = (
        await client.post(
            "/api/camps",
            headers={"Authorization": f"Bearer {adm_tok}"},
            json={
                "title": "Metro Multi-Day Camp",
                "description": "Scheduled appointments across two days.",
                "location_id": loc_id,
                "start_datetime": other_day1.isoformat(),
                "end_datetime": other_day2.isoformat(),
                "max_capacity": 100,
                "initial_state": "REGISTRATION_OPEN",
                "doctor_user_ids": [doc1["user"]["id"], doc2["user"]["id"]],
            },
        )
    ).json()["id"]

    # Assign organizer to camp1 cleanly by creating a second organizer camp or reading via admin
    camp_org_id = (
        await client.post(
            "/api/camps",
            headers={"Authorization": f"Bearer {org_tok}"},
            json={
                "title": "Org Multi-Day Clinic",
                "description": "Organizer clinic with intelligent slot scheduling.",
                "location_id": loc_id,
                "start_datetime": day1.isoformat(),
                "end_datetime": day2.isoformat(),
                "max_capacity": 100,
                "initial_state": "DRAFT",
                "doctor_user_ids": [doc1["user"]["id"], doc2["user"]["id"]],
            },
        )
    ).json()["id"]
    await client.post(
        f"/api/camps/{camp_org_id}/submit",
        headers={"Authorization": f"Bearer {org_tok}"},
        json={},
    )
    await client.post(
        f"/api/camps/{camp_org_id}/approve",
        headers={"Authorization": f"Bearer {adm_tok}"},
        json={},
    )
    await client.post(
        f"/api/camps/{camp_org_id}/open-registration",
        headers={"Authorization": f"Bearer {org_tok}"},
        json={},
    )

    return {
        "adm_tok": adm_tok,
        "org_tok": org_tok,
        "doc1_tok": await _login(client, "doc1.sched@example.com"),
        "doc2_tok": await _login(client, "doc2.sched@example.com"),
        "doc1_id": doc1["user"]["id"],
        "doc2_id": doc2["user"]["id"],
        "unver_doc_id": unver_doc["user"]["id"],
        "pat1_tok": await _login(client, "p1.sched@example.com"),
        "pat2_tok": await _login(client, "p2.sched@example.com"),
        "pat3_tok": await _login(client, "p3.sched@example.com"),
        "pat1_id": pat1["user"]["id"],
        "pat2_id": pat2["user"]["id"],
        "pat3_id": pat3["user"]["id"],
        "camp1_id": camp1_id,
        "camp_org_id": camp_org_id,
        "day1": day1,
        "day2": day2,
    }


async def test_doctor_availability_breaks_leave_slot_gen_and_concurrency(
    client: AsyncClient, db_session: AsyncSession, test_mailer: EmailService
) -> None:
    fx = await _setup_scheduling_fixture(client, db_session, test_mailer)
    doc1_hdr = {"Authorization": f"Bearer {fx['doc1_tok']}"}
    doc2_hdr = {"Authorization": f"Bearer {fx['doc2_tok']}"}
    pat1_hdr = {"Authorization": f"Bearer {fx['pat1_tok']}"}
    pat2_hdr = {"Authorization": f"Bearer {fx['pat2_tok']}"}
    pat3_hdr = {"Authorization": f"Bearer {fx['pat3_tok']}"}

    d1_date = fx["day1"].date()
    d2_date = (fx["day1"] + timedelta(days=1)).date()

    # 1. Invalid availability rejected (end <= start, break outside working hours)
    bad_range = await client.post(
        "/api/doctor/availability/weekly",
        headers=doc1_hdr,
        json={
            "day_of_week": d1_date.weekday(),
            "start_time": "12:00",
            "end_time": "09:00",
        },
    )
    assert bad_range.status_code == 422

    bad_break = await client.post(
        "/api/doctor/availability/weekly",
        headers=doc1_hdr,
        json={
            "day_of_week": d1_date.weekday(),
            "start_time": "09:00",
            "end_time": "12:00",
            "break_start_time": "12:30",
            "break_end_time": "13:00",
        },
    )
    assert bad_break.status_code == 422

    # 2. Valid weekly availability for day1 (09:00-11:00 with 10:00-10:30 break, 30-min slots)
    ok_rule = await client.post(
        "/api/doctor/availability/weekly",
        headers=doc1_hdr,
        json={
            "camp_id": fx["camp_org_id"],
            "day_of_week": d1_date.weekday(),
            "start_time": "09:00",
            "end_time": "11:00",
            "slot_duration_minutes": 30,
            "break_start_time": "10:00",
            "break_end_time": "10:30",
            "timezone_name": "UTC",
        },
    )
    assert ok_rule.status_code == 201, ok_rule.text
    rule_id = ok_rule.json()["id"]

    # Overlapping rule rejected (409)
    overlap_rule = await client.post(
        "/api/doctor/availability/weekly",
        headers=doc1_hdr,
        json={
            "camp_id": fx["camp_org_id"],
            "day_of_week": d1_date.weekday(),
            "start_time": "10:00",
            "end_time": "13:00",
        },
    )
    assert overlap_rule.status_code == 409

    # Doctor 2 cannot delete Doctor 1's rule (403 IDOR)
    assert (
        await client.delete(
            f"/api/doctor/availability/weekly/{rule_id}", headers=doc2_hdr
        )
    ).status_code == 403

    # Configure day2 rule for Doctor 1 AND then add LEAVE exception on day2
    assert (
        await client.post(
            "/api/doctor/availability/weekly",
            headers=doc1_hdr,
            json={
                "camp_id": fx["camp_org_id"],
                "day_of_week": d2_date.weekday(),
                "start_time": "09:00",
                "end_time": "11:00",
            },
        )
    ).status_code == 201
    assert (
        await client.post(
            "/api/doctor/availability/exceptions",
            headers=doc1_hdr,
            json={
                "exception_date": d2_date.isoformat(),
                "exception_type": "LEAVE",
                "reason": "Medical conference",
            },
        )
    ).status_code == 201

    # Give Doctor 2 slots on day1 at 14:00-15:00 for recommendation comparison
    assert (
        await client.post(
            "/api/doctor/availability/weekly",
            headers=doc2_hdr,
            json={
                "camp_id": fx["camp_org_id"],
                "day_of_week": d1_date.weekday(),
                "start_time": "14:00",
                "end_time": "15:00",
            },
        )
    ).status_code == 201

    # 3. Verify generated slots for Doc1 at camp_org_id:
    # Day1 09:00-11:00 minus 10:00-10:30 break => 09:00, 09:30, 10:30 (strictly 3 slots!)
    # Day2 blocked entirely by LEAVE!
    gen = (
        await client.get(
            "/api/appointments/slots",
            headers=pat1_hdr,
            params={"camp_id": fx["camp_org_id"], "doctor_user_id": fx["doc1_id"]},
        )
    ).json()
    starts = [datetime.fromisoformat(s["slot_start"]).strftime("%H:%M") for s in gen["slots"]]
    assert starts == ["09:00", "09:30", "10:30"], gen["slots"]
    assert all(
        datetime.fromisoformat(s["slot_start"]).date() == d1_date for s in gen["slots"]
    )
    assert gen["recommendations"]["earliest_slot"] is not None
    assert len(gen["recommendations"]["alternative_doctors"]) >= 1

    # 4. Booking inside break, outside availability, on leave, or unverified doc rejected
    break_dt = datetime.combine(d1_date, datetime.strptime("10:00", "%H:%M").time(), tzinfo=UTC)
    leave_dt = datetime.combine(d2_date, datetime.strptime("09:00", "%H:%M").time(), tzinfo=UTC)
    assert (
        await client.post(
            "/api/appointments",
            headers=pat1_hdr,
            json={
                "camp_id": fx["camp_org_id"],
                "doctor_user_id": fx["doc1_id"],
                "slot_start": break_dt.isoformat(),
            },
        )
    ).status_code == 400
    assert (
        await client.post(
            "/api/appointments",
            headers=pat1_hdr,
            json={
                "camp_id": fx["camp_org_id"],
                "doctor_user_id": fx["doc1_id"],
                "slot_start": leave_dt.isoformat(),
            },
        )
    ).status_code == 400
    assert (
        await client.post(
            "/api/appointments",
            headers=pat1_hdr,
            json={
                "camp_id": fx["camp_org_id"],
                "doctor_user_id": fx["unver_doc_id"],
                "slot_start": gen["slots"][0]["slot_start"],
            },
        )
    ).status_code == 400

    # 5. Concurrency test: Patient 1 & Patient 2 book the SAME exclusive slot 09:00 simultaneously
    slot0 = gen["slots"][0]["slot_start"]
    b1, b2 = await asyncio.gather(
        client.post(
            "/api/appointments",
            headers=pat1_hdr,
            json={
                "camp_id": fx["camp_org_id"],
                "doctor_user_id": fx["doc1_id"],
                "slot_start": slot0,
                "reason": "Blood pressure review",
            },
        ),
        client.post(
            "/api/appointments",
            headers=pat2_hdr,
            json={
                "camp_id": fx["camp_org_id"],
                "doctor_user_id": fx["doc1_id"],
                "slot_start": slot0,
                "reason": "Routine cardiac check",
            },
        ),
    )
    assert sorted([b1.status_code, b2.status_code]) == [201, 409], (b1.text, b2.text)

    # Verify strictly 1 DB row for that slot
    appts = (
        await db_session.execute(
            select(Appointment).where(
                Appointment.camp_id == UUID(fx["camp_org_id"]),
                Appointment.doctor_user_id == UUID(fx["doc1_id"]),
            )
        )
    ).scalars().all()
    assert len(appts) == 1

    winner_hdr = pat1_hdr if b1.status_code == 201 else pat2_hdr
    winner_id = (b1 if b1.status_code == 201 else b2).json()["id"]

    # Same patient duplicate booking at same camp rejected (409)
    assert (
        await client.post(
            "/api/appointments",
            headers=winner_hdr,
            json={
                "camp_id": fx["camp_org_id"],
                "doctor_user_id": fx["doc1_id"],
                "slot_start": gen["slots"][1]["slot_start"],
            },
        )
    ).status_code == 409

    # Pat 3 cannot access/cancel winner's appointment (403 IDOR)
    assert (
        await client.get(f"/api/appointments/{winner_id}", headers=pat3_hdr)
    ).status_code == 403
    assert (
        await client.patch(
            f"/api/appointments/{winner_id}/cancel",
            headers=pat3_hdr,
            json={"reason": "Hijack"},
        )
    ).status_code == 403


async def test_reschedule_lifecycle_waitlist_notifications_and_role_views(
    client: AsyncClient, db_session: AsyncSession, test_mailer: EmailService
) -> None:
    fx = await _setup_scheduling_fixture(client, db_session, test_mailer)
    doc1_hdr = {"Authorization": f"Bearer {fx['doc1_tok']}"}
    doc2_hdr = {"Authorization": f"Bearer {fx['doc2_tok']}"}
    pat1_hdr = {"Authorization": f"Bearer {fx['pat1_tok']}"}
    pat2_hdr = {"Authorization": f"Bearer {fx['pat2_tok']}"}
    org_hdr = {"Authorization": f"Bearer {fx['org_tok']}"}

    d1_date = fx["day1"].date()
    assert (
        await client.post(
            "/api/doctor/availability/weekly",
            headers=doc1_hdr,
            json={
                "camp_id": fx["camp_org_id"],
                "day_of_week": d1_date.weekday(),
                "start_time": "09:00",
                "end_time": "10:00",
                "slot_duration_minutes": 30,
            },
        )
    ).status_code == 201

    gen = (
        await client.get(
            "/api/appointments/slots",
            headers=pat1_hdr,
            params={"camp_id": fx["camp_org_id"], "doctor_user_id": fx["doc1_id"]},
        )
    ).json()
    slot_a = gen["slots"][0]["slot_start"]
    slot_b = gen["slots"][1]["slot_start"]

    # Pat 1 books slot_a; Pat 2 joins waitlist for day1 (and duplicate join blocked 409)
    appt1 = (
        await client.post(
            "/api/appointments",
            headers=pat1_hdr,
            json={
                "camp_id": fx["camp_org_id"],
                "doctor_user_id": fx["doc1_id"],
                "slot_start": slot_a,
                "reason": "Annual exam",
            },
        )
    ).json()

    wl_join = await client.post(
        "/api/appointments/waitlist",
        headers=pat2_hdr,
        json={
            "camp_id": fx["camp_org_id"],
            "desired_date": d1_date.isoformat(),
            "doctor_user_id": fx["doc1_id"],
            "reason": "Prefer morning",
        },
    )
    assert wl_join.status_code == 201
    wl_id = wl_join.json()["id"]
    assert (
        await client.post(
            "/api/appointments/waitlist",
            headers=pat2_hdr,
            json={
                "camp_id": fx["camp_org_id"],
                "desired_date": d1_date.isoformat(),
                "doctor_user_id": fx["doc1_id"],
            },
        )
    ).status_code == 409

    # Pat 1 reschedules from slot_a -> slot_b: original marked RESCHEDULED, waitlist OFFERED slot_a
    resched = await client.post(
        f"/api/appointments/{appt1['id']}/reschedule",
        headers=pat1_hdr,
        json={"new_slot_start": slot_b, "reason": "Later bus arrival"},
    )
    assert resched.status_code == 200, resched.text
    new_appt_id = resched.json()["id"]
    assert resched.json()["rescheduled_from_id"] == appt1["id"]

    old_detail = (
        await client.get(f"/api/appointments/{appt1['id']}", headers=pat1_hdr)
    ).json()
    assert old_detail["lifecycle_state"] == "RESCHEDULED"
    assert len(old_detail["history"]) == 2

    # Waitlisted Pat 2 has NOT been auto-booked yet, holds OFFERED status, and confirms manually
    wl_list = (
        await client.get("/api/appointments/waitlist", headers=pat2_hdr)
    ).json()
    assert wl_list[0]["status"] == "OFFERED"
    accepted = await client.post(
        f"/api/appointments/waitlist/{wl_id}/accept", headers=pat2_hdr
    )
    assert accepted.status_code == 200, accepted.text
    assert datetime.fromisoformat(accepted.json()["slot_start"]).replace(
        tzinfo=UTC
    ) == datetime.fromisoformat(slot_a.replace("Z", "+00:00"))

    # Enforce cancellation window governance setting on Pat 2
    db_session.add(
        PlatformSetting(
            key="appointment_cancellation_window_hours",
            value="999",
            description="Minimum advance cancellation window in hours",
        )
    )
    await db_session.commit()
    win_block = await client.patch(
        f"/api/appointments/{accepted.json()['id']}/cancel",
        headers=pat2_hdr,
        json={"reason": "Last minute change"},
    )
    assert win_block.status_code == 400

    # Doctor 2 cannot progress Doctor 1's appointment (403 IDOR)
    assert (
        await client.patch(
            f"/api/appointments/{new_appt_id}/status",
            headers=doc2_hdr,
            json={"lifecycle_state": "CHECKED_IN"},
        )
    ).status_code == 403

    # Doctor 1 progresses appointment lifecycle: CONFIRMED -> CHECKED_IN -> IN_PROGRESS -> COMPLETED
    for st in ("CHECKED_IN", "IN_PROGRESS", "COMPLETED"):
        st_r = await client.patch(
            f"/api/appointments/{new_appt_id}/status",
            headers=doc1_hdr,
            json={"lifecycle_state": st, "note": f"Stage {st}"},
        )
        assert st_r.status_code == 200
        assert st_r.json()["lifecycle_state"] == st

    # Invalid transition from COMPLETED -> IN_PROGRESS rejected (400)
    assert (
        await client.patch(
            f"/api/appointments/{new_appt_id}/status",
            headers=doc1_hdr,
            json={"lifecycle_state": "IN_PROGRESS"},
        )
    ).status_code == 400

    # Doctor calendar & Organizer camp schedule overview reflect real totals without PII leaks
    doc_sched = (await client.get("/api/doctor/schedule", headers=doc1_hdr)).json()
    assert len(doc_sched["appointments"]) >= 2

    org_ov = (
        await client.get(
            f"/api/organizer/camps/{fx['camp_org_id']}/schedule", headers=org_hdr
        )
    ).json()
    assert org_ov["completed_count"] == 1
    assert org_ov["confirmed_count"] == 1
    assert len(org_ov["doctor_coverage"]) >= 1

    # Verify notifications generated for Patient 1, Patient 2, Doctor 1
    for uid in (fx["pat1_id"], fx["pat2_id"], fx["doc1_id"]):
        notifs = (
            await db_session.execute(
                select(Notification).where(Notification.user_id == UUID(uid))
            )
        ).scalars().all()
        assert len(notifs) >= 1
