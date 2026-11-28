"""Comprehensive Step 08 tests for Patient Portal workflows, booking rules, and IDOR prevention."""

from datetime import UTC, datetime, timedelta
from uuid import UUID

from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.security import encrypt_field, hash_password
from app.models.auth import AuthAuditLog
from app.models.medical_record import (
    Consultation,
    ConsultationStatus,
    MedicalRecord,
    Prescription,
    PrescriptionItem,
)
from app.models.user import AccountStatus, User, UserRole
from app.services.email_service import EmailService

STRONG_PASS = "PatientPass#2026"


async def _seed_admin(db: AsyncSession) -> User:
    admin = User(
        email="adm.pat@schcms-demo.org",
        password_hash=hash_password(STRONG_PASS),
        full_name="Portal Admin",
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
            "phone": "+15550181234",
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


async def _login(client: AsyncClient, email: str) -> str:
    resp = await client.post(
        "/api/auth/login",
        json={"email": email, "password": STRONG_PASS, "remember_me": False},
    )
    assert resp.status_code == 200, resp.text
    return resp.json()["access_token"]


async def test_patient_routes_reject_non_patient(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    """Unauthenticated and non-PATIENT roles cannot access /api/patient/*."""
    assert (await client.get("/api/patient/overview")).status_code == 401

    admin = await _seed_admin(db_session)
    adm_token = await _login(client, admin.email)
    resp = await client.get(
        "/api/patient/overview",
        headers={"Authorization": f"Bearer {adm_token}"},
    )
    assert resp.status_code == 403


async def test_patient_portal_end_to_end_and_idor_isolation(
    client: AsyncClient,
    test_mailer: EmailService,
    db_session: AsyncSession,
) -> None:
    """Verify discovery, registration, booking, records, Rx, profile, and IDOR blocks."""
    admin = await _seed_admin(db_session)
    adm_headers = {"Authorization": f"Bearer {await _login(client, admin.email)}"}

    pat_a = await _register_verify(
        client,
        test_mailer,
        role="PATIENT",
        email="alice.pat@example.com",
        full_name="Alice Patient",
        extra={"city": "West Sector"},
    )
    await _register_verify(
        client,
        test_mailer,
        role="PATIENT",
        email="bob.pat@example.com",
        full_name="Bob Patient",
    )
    doc = await _register_verify(
        client,
        test_mailer,
        role="DOCTOR",
        email="dr.pat@example.com",
        full_name="Dr. Samira Patel",
        extra={
            "license_number": "PAT-DOC-555",
            "qualifications": "MBBS, MD",
            "specialization": "Family Medicine",
        },
    )
    await client.patch(
        f"/api/admin/doctors/{doc['id']}/verify",
        json={"decision": "APPROVED"},
        headers=adm_headers,
    )

    alice_headers = {"Authorization": f"Bearer {await _login(client, 'alice.pat@example.com')}"}
    bob_headers = {"Authorization": f"Bearer {await _login(client, 'bob.pat@example.com')}"}

    # Initial overview zero state
    ov0 = await client.get("/api/patient/overview", headers=alice_headers)
    assert ov0.status_code == 200
    assert ov0.json()["registered_camps"] == 0
    assert ov0.json()["upcoming_appointments"] == 0

    # Admin creates venue, an open camp (capacity=1), and a cancelled camp
    loc = await client.post(
        "/api/admin/locations",
        json={
            "name": "West Community Hall",
            "address_line": "88 Care Lane",
            "city": "West Sector",
            "max_stations": 4,
        },
        headers=adm_headers,
    )
    loc_id = loc.json()["id"]
    now = datetime.now(UTC)

    open_camp = (
        await client.post(
            "/api/admin/camps",
            json={
                "title": "West Sector Wellness Camp",
                "description": "General checkup and preventive screening camp.",
                "location_id": loc_id,
                "specialties": ["Family Medicine", "Preventive Screening"],
                "start_datetime": (now + timedelta(days=2)).isoformat(),
                "end_datetime": (now + timedelta(days=2, hours=3)).isoformat(),
                "max_capacity": 1,
                "status": "UPCOMING",
                "doctor_user_ids": [doc["id"]],
            },
            headers=adm_headers,
        )
    ).json()

    closed_camp = (
        await client.post(
            "/api/admin/camps",
            json={
                "title": "Cancelled Camp",
                "description": "Closed camp test.",
                "location_id": loc_id,
                "specialties": ["General"],
                "start_datetime": (now + timedelta(days=5)).isoformat(),
                "end_datetime": (now + timedelta(days=5, hours=3)).isoformat(),
                "max_capacity": 20,
                "status": "CANCELLED",
            },
            headers=adm_headers,
        )
    ).json()

    # Discovery returns open camp only
    disc = await client.get(
        "/api/patient/camps?search=West&service=Preventive",
        headers=alice_headers,
    )
    assert disc.status_code == 200
    assert disc.json()["total"] == 1
    assert disc.json()["items"][0]["id"] == open_camp["id"]

    # Cannot register for cancelled camp
    bad_reg = await client.post(
        f"/api/patient/camps/{closed_camp['id']}/register",
        headers=alice_headers,
    )
    assert bad_reg.status_code == 400

    # Alice registers for open camp
    reg_a = await client.post(
        f"/api/patient/camps/{open_camp['id']}/register",
        headers=alice_headers,
    )
    assert reg_a.status_code == 201
    reg_a_id = reg_a.json()["id"]

    # Duplicate registration rejected (409)
    dup_reg = await client.post(
        f"/api/patient/camps/{open_camp['id']}/register",
        headers=alice_headers,
    )
    assert dup_reg.status_code == 409

    # Capacity=1 blocks Bob (409)
    full_reg = await client.post(
        f"/api/patient/camps/{open_camp['id']}/register",
        headers=bob_headers,
    )
    assert full_reg.status_code == 409

    # Slots available for open_camp -> Alice books slot 0
    slots = await client.get(
        f"/api/patient/camps/{open_camp['id']}/slots",
        headers=alice_headers,
    )
    assert slots.status_code == 200
    assert len(slots.json()) >= 2
    first_slot = slots.json()[0]

    booked = await client.post(
        "/api/patient/appointments",
        json={
            "camp_id": open_camp["id"],
            "doctor_user_id": first_slot["doctor_user_id"],
            "slot_start": first_slot["slot_start"],
            "reason": "Annual checkup",
        },
        headers=alice_headers,
    )
    assert booked.status_code == 201
    appt_id = booked.json()["id"]

    # Bob cannot book the same already-taken slot (409)
    bob_conflict = await client.post(
        "/api/patient/appointments",
        json={
            "camp_id": open_camp["id"],
            "doctor_user_id": first_slot["doctor_user_id"],
            "slot_start": first_slot["slot_start"],
        },
        headers=bob_headers,
    )
    assert bob_conflict.status_code == 409

    # Bob CANNOT cancel Alice's appointment or registration (403 IDOR)
    assert (
        await client.patch(
            f"/api/patient/appointments/{appt_id}",
            json={"action": "CANCEL"},
            headers=bob_headers,
        )
    ).status_code == 403
    assert (
        await client.post(
            f"/api/patient/registrations/{reg_a_id}/cancel",
            headers=bob_headers,
        )
    ).status_code == 403

    # Alice reschedules to slot 1, then cancels
    second_slot = slots.json()[1]
    resched = await client.patch(
        f"/api/patient/appointments/{appt_id}",
        json={"action": "RESCHEDULE", "new_slot_start": second_slot["slot_start"]},
        headers=alice_headers,
    )
    assert resched.status_code == 200

    cancel_appt = await client.patch(
        f"/api/patient/appointments/{appt_id}",
        json={"action": "CANCEL"},
        headers=alice_headers,
    )
    assert cancel_appt.status_code == 200
    assert cancel_appt.json()["status"] == "CANCELLED"

    # Seed clinician-authored Consultation, MedicalRecord & Prescription for Alice
    consult = Consultation(
        camp_id=UUID(open_camp["id"]),
        patient_user_id=UUID(pat_a["id"]),
        doctor_user_id=UUID(doc["id"]),
        observations_encrypted=encrypt_field("BP 118/76 mmHg, clear chest auscultation."),
        diagnosis_encrypted=encrypt_field("Healthy preventive baseline."),
        follow_up_instructions="Continue balanced hydration and annual screening.",
        status=ConsultationStatus.COMPLETED,
    )
    db_session.add(consult)
    await db_session.flush()

    rec = MedicalRecord(
        patient_user_id=UUID(pat_a["id"]),
        assigned_doctor_id=UUID(doc["id"]),
        camp_id=UUID(open_camp["id"]),
        consultation_id=consult.id,
        record_type="CONSULTATION",
        title="Preventive Baseline Summary",
        encrypted_summary=encrypt_field("Vitals nominal during camp screening.") or b"",
        observations_encrypted=encrypt_field("BP 118/76, HR 72"),
        diagnosis_encrypted=encrypt_field("Normal wellness screening"),
        follow_up_instructions="Follow up in 12 months.",
        document_name="baseline-summary.txt",
    )
    rx = Prescription(
        prescription_code="RX-TEST-001",
        patient_user_id=UUID(pat_a["id"]),
        doctor_user_id=UUID(doc["id"]),
        consultation_id=consult.id,
        camp_id=UUID(open_camp["id"]),
        general_instructions="Take with water after meals.",
        items=[
            PrescriptionItem(
                medication_name="Vitamin D3",
                dosage="1000 IU",
                frequency="Once daily",
                duration_days=30,
                instructions="Morning with breakfast",
            )
        ],
    )
    db_session.add_all([rec, rx])
    await db_session.commit()

    # Alice reads & downloads her record and prescription
    recs_a = await client.get("/api/patient/medical-records", headers=alice_headers)
    assert recs_a.status_code == 200
    assert len(recs_a.json()) == 1
    assert recs_a.json()[0]["diagnosis"] == "Normal wellness screening"

    dl_rec = await client.get(
        f"/api/patient/medical-records/{rec.id}/download",
        headers=alice_headers,
    )
    assert dl_rec.status_code == 200
    assert "Normal wellness screening" in dl_rec.text

    rxs_a = await client.get("/api/patient/prescriptions", headers=alice_headers)
    assert rxs_a.status_code == 200
    assert rxs_a.json()[0]["prescription_code"] == "RX-TEST-001"
    assert rxs_a.json()[0]["items"][0]["medication_name"] == "Vitamin D3"

    dl_rx = await client.get(
        f"/api/patient/prescriptions/{rx.id}/download",
        headers=alice_headers,
    )
    assert dl_rx.status_code == 200
    assert "Vitamin D3" in dl_rx.text

    # Bob CANNOT access or download Alice's record or prescription (403 + Audit Log)
    assert (
        await client.get(f"/api/patient/medical-records/{rec.id}", headers=bob_headers)
    ).status_code == 403
    assert (
        await client.get(
            f"/api/patient/medical-records/{rec.id}/download", headers=bob_headers
        )
    ).status_code == 403
    assert (
        await client.get(f"/api/patient/prescriptions/{rx.id}", headers=bob_headers)
    ).status_code == 403

    idor_logs = (
        await db_session.execute(
            select(AuthAuditLog).where(AuthAuditLog.action == "PATIENT_IDOR_BLOCKED")
        )
    ).scalars().all()
    assert len(idor_logs) >= 4

    # Health history endpoint
    hist = await client.get("/api/patient/history", headers=alice_headers)
    assert hist.status_code == 200
    assert len(hist.json()["consultations"]) == 1

    # Profile update & completion recalculation
    prof_upd = await client.put(
        "/api/patient/profile",
        json={
            "full_name": "Alice Patient Updated",
            "phone": "+15550190000",
            "date_of_birth": "1995-06-15",
            "address_line": "45 Park Ave",
            "city": "West Sector",
            "gender": "Female",
            "blood_group": "O+",
            "emergency_contact": "Jane Doe (+15550191111)",
        },
        headers=alice_headers,
    )
    assert prof_upd.status_code == 200
    assert prof_upd.json()["profile_completion_percent"] == 100
    assert prof_upd.json()["emergency_contact"] == "Jane Doe (+15550191111)"

    # Notifications read flow
    notifs = await client.get("/api/patient/notifications", headers=alice_headers)
    assert notifs.status_code == 200
    assert notifs.json()["unread_count"] >= 1
    assert (
        await client.post("/api/patient/notifications/read-all", headers=alice_headers)
    ).status_code == 200
