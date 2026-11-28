"""Step 16 structured prescription lifecycle, validation, versioning, and print rendering."""

import html
import json
from datetime import UTC, date, datetime, timedelta
from uuid import UUID, uuid4

from fastapi import HTTPException, status
from sqlalchemy import desc, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.core.security import decrypt_field, encrypt_field
from app.models import (
    DoctorProfile,
    HealthCamp,
    NotificationCategory,
    PatientProfile,
    Prescription,
    PrescriptionItem,
    PrescriptionStatus,
    PrescriptionVersion,
    User,
)
from app.schemas.doctor import (
    DoctorPrescriptionCreateRequest,
    DoctorPrescriptionItem,
    DoctorPrescriptionMedicationItem,
)
from app.schemas.patient import (
    PatientPrescriptionItem,
    PrescriptionMedicationItem,
)
from app.schemas.prescription import (
    PrescriptionAmendRequest,
    PrescriptionCancelRequest,
    PrescriptionDraftUpdateRequest,
    PrescriptionVersionItem,
    PrescriptionVersionItemSnapshot,
)
from app.services.audit_service import record_audit
from app.services.doctor_service import (
    _deny_idor,
    _ensure_doctor_assigned_to_camp,
    _ensure_doctor_authorized_for_patient,
    _get_owned_consultation,
)
from app.services.notification_service import notify_user


def compute_incomplete_warnings(items: list[PrescriptionItem]) -> list[str]:
    """Flag incomplete optional clinical safety fields without auto-substituting data."""
    warnings: list[str] = []
    for idx, item in enumerate(items, start=1):
        missing: list[str] = []
        if not item.strength:
            missing.append("strength")
        if not item.route:
            missing.append("route")
        if not item.quantity:
            missing.append("quantity")
        if not item.instructions:
            missing.append("administration instructions")
        if missing:
            warnings.append(
                f"Item #{idx} ({item.medication_name}): missing {', '.join(missing)}."
            )
    return warnings


def _effective_status(rx: Prescription) -> PrescriptionStatus:
    """Resolve EXPIRED status only when an explicit expires_at timestamp has passed."""
    if (
        rx.status in (PrescriptionStatus.ISSUED, PrescriptionStatus.AMENDED)
        and rx.expires_at is not None
    ):
        exp = rx.expires_at
        if exp.tzinfo is None:
            exp = exp.replace(tzinfo=UTC)
        if exp < datetime.now(UTC):
            return PrescriptionStatus.EXPIRED
    return rx.status


def _snapshot_items_json(items: list[PrescriptionItem]) -> str:
    payload = [
        PrescriptionVersionItemSnapshot(
            medication_name=item.medication_name,
            strength=item.strength,
            formulation=item.formulation,
            dose_amount=item.dose_amount,
            dose_unit=item.dose_unit,
            dosage=item.dosage,
            frequency=item.frequency,
            duration_days=item.duration_days,
            quantity=item.quantity,
            route=item.route,
            instructions=item.instructions,
        ).model_dump()
        for item in items
    ]
    return json.dumps(payload)


def _record_version_snapshot(
    db: AsyncSession,
    rx: Prescription,
    *,
    version_number: int,
    status_value: PrescriptionStatus,
    edited_by_user_id: UUID | None,
    change_reason: str | None,
    recorded_at: datetime,
) -> None:
    db.add(
        PrescriptionVersion(
            prescription_id=rx.id,
            version_number=version_number,
            status=status_value,
            general_instructions=rx.general_instructions,
            items_snapshot_json=_snapshot_items_json(rx.items),
            edited_by_user_id=edited_by_user_id,
            change_reason=change_reason,
            recorded_at=recorded_at,
        )
    )


async def ensure_prescription_baseline_version(
    db: AsyncSession, rx: Prescription
) -> None:
    """Ensure legacy or initial ISSUED prescriptions have an immutable v1 snapshot."""
    existing = (
        await db.execute(
            select(PrescriptionVersion.id).where(
                PrescriptionVersion.prescription_id == rx.id
            )
        )
    ).first()
    if existing is not None or rx.status == PrescriptionStatus.DRAFT:
        return
    _record_version_snapshot(
        db,
        rx,
        version_number=1,
        status_value=PrescriptionStatus.ISSUED,
        edited_by_user_id=rx.doctor_user_id,
        change_reason="Initial clinician prescription issued",
        recorded_at=rx.issued_at,
    )
    await db.flush()


async def serialize_doctor_prescription(
    db: AsyncSession,
    p: Prescription,
    *,
    include_clinician_notes: bool = True,
) -> DoctorPrescriptionItem:
    pat_row = (
        await db.execute(
            select(User.full_name, PatientProfile.patient_code)
            .outerjoin(PatientProfile, PatientProfile.user_id == User.id)
            .where(User.id == p.patient_user_id)
        )
    ).first()
    doc_name = None
    if p.doctor_user_id:
        doc_name = (
            await db.execute(select(User.full_name).where(User.id == p.doctor_user_id))
        ).scalar_one_or_none()
    camp_title = None
    if p.camp_id:
        camp_title = (
            await db.execute(select(HealthCamp.title).where(HealthCamp.id == p.camp_id))
        ).scalar_one_or_none()

    return DoctorPrescriptionItem(
        id=p.id,
        prescription_code=p.prescription_code,
        patient_user_id=p.patient_user_id,
        patient_name=pat_row[0] if pat_row else "Patient",
        patient_code=(
            pat_row[1]
            if pat_row and pat_row[1]
            else f"SCH-PAT-{str(p.patient_user_id)[:8].upper()}"
        ),
        doctor_user_id=p.doctor_user_id,
        doctor_name=doc_name,
        camp_id=p.camp_id,
        camp_title=camp_title,
        consultation_id=p.consultation_id,
        status=_effective_status(p),
        version_number=p.version_number,
        issued_at=p.issued_at,
        expires_at=p.expires_at,
        general_instructions=p.general_instructions,
        clinician_notes=(
            decrypt_field(p.clinician_notes_encrypted) if include_clinician_notes else None
        ),
        amendment_reason=p.amendment_reason,
        amended_at=p.amended_at,
        cancellation_reason=p.cancellation_reason,
        cancelled_at=p.cancelled_at,
        incomplete_warnings=compute_incomplete_warnings(p.items),
        items=[
            DoctorPrescriptionMedicationItem(
                id=item.id,
                medication_name=item.medication_name,
                strength=item.strength,
                formulation=item.formulation,
                dose_amount=item.dose_amount,
                dose_unit=item.dose_unit,
                dosage=item.dosage,
                frequency=item.frequency,
                duration_days=item.duration_days,
                quantity=item.quantity,
                route=item.route,
                instructions=item.instructions,
                item_notes=item.item_notes,
            )
            for item in p.items
        ],
    )


async def serialize_patient_prescription(
    db: AsyncSession, p: Prescription
) -> PatientPrescriptionItem:
    doc_name = None
    doc_spec = None
    doc_lic_masked = None
    if p.doctor_user_id:
        doc_row = (
            await db.execute(
                select(
                    User.full_name,
                    DoctorProfile.specialization,
                    DoctorProfile.license_number,
                )
                .outerjoin(DoctorProfile, DoctorProfile.user_id == User.id)
                .where(User.id == p.doctor_user_id)
            )
        ).first()
        if doc_row:
            doc_name = doc_row[0]
            doc_spec = doc_row[1]
            raw_lic = doc_row[2]
            if raw_lic and len(raw_lic) >= 4:
                doc_lic_masked = f"***{raw_lic[-4:]}"

    camp_title = None
    if p.camp_id:
        camp_title = (
            await db.execute(select(HealthCamp.title).where(HealthCamp.id == p.camp_id))
        ).scalar_one_or_none()

    return PatientPrescriptionItem(
        id=p.id,
        prescription_code=p.prescription_code,
        doctor_name=doc_name,
        doctor_specialization=doc_spec,
        doctor_license_masked=doc_lic_masked,
        camp_title=camp_title,
        consultation_id=p.consultation_id,
        status=_effective_status(p),
        version_number=p.version_number,
        issued_at=p.issued_at,
        expires_at=p.expires_at,
        general_instructions=p.general_instructions,
        amendment_reason=p.amendment_reason,
        amended_at=p.amended_at,
        cancellation_reason=p.cancellation_reason,
        cancelled_at=p.cancelled_at,
        items=[
            PrescriptionMedicationItem(
                id=item.id,
                medication_name=item.medication_name,
                strength=item.strength,
                formulation=item.formulation,
                dose_amount=item.dose_amount,
                dose_unit=item.dose_unit,
                dosage=item.dosage,
                frequency=item.frequency,
                duration_days=item.duration_days,
                quantity=item.quantity,
                route=item.route,
                instructions=item.instructions,
            )
            for item in p.items
        ],
    )


def _build_item_models(items_input) -> list[PrescriptionItem]:
    models: list[PrescriptionItem] = []
    for m in items_input:
        dosage_str = (
            m.dosage.strip()
            if getattr(m, "dosage", None) and m.dosage.strip()
            else f"{m.dose_amount} {m.dose_unit}".strip()
        )
        models.append(
            PrescriptionItem(
                medication_name=m.medication_name.strip(),
                strength=(
                    m.strength.strip()
                    if getattr(m, "strength", None) and m.strength.strip()
                    else None
                ),
                formulation=(
                    m.formulation.strip()
                    if getattr(m, "formulation", None) and m.formulation.strip()
                    else None
                ),
                dose_amount=(
                    m.dose_amount.strip()
                    if getattr(m, "dose_amount", None) and m.dose_amount.strip()
                    else None
                ),
                dose_unit=(
                    m.dose_unit.strip()
                    if getattr(m, "dose_unit", None) and m.dose_unit.strip()
                    else None
                ),
                dosage=dosage_str,
                frequency=m.frequency.strip(),
                duration_days=m.duration_days,
                quantity=(
                    m.quantity.strip()
                    if getattr(m, "quantity", None) and m.quantity.strip()
                    else None
                ),
                route=m.route.strip() if m.route and m.route.strip() else None,
                instructions=(
                    m.instructions.strip()
                    if m.instructions and m.instructions.strip()
                    else None
                ),
                item_notes=(
                    m.item_notes.strip()
                    if getattr(m, "item_notes", None) and m.item_notes.strip()
                    else None
                ),
            )
        )
    return models


async def _load_owned_rx_for_doctor(
    db: AsyncSession,
    doctor: User,
    prescription_id: UUID,
    ip_address: str | None,
) -> Prescription:
    rx = (
        await db.execute(
            select(Prescription)
            .options(selectinload(Prescription.items))
            .where(Prescription.id == prescription_id)
        )
    ).scalar_one_or_none()
    if rx is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Prescription not found."
        )
    if rx.doctor_user_id != doctor.id:
        await _deny_idor(
            db,
            doctor=doctor,
            action="DOCTOR_IDOR_BLOCKED",
            resource_type="prescription",
            resource_id=str(prescription_id),
            ip_address=ip_address,
            detail="Only the authoring verified physician may modify or view this order.",
        )
    return rx


async def create_structured_prescription(
    db: AsyncSession,
    doctor: User,
    payload: DoctorPrescriptionCreateRequest,
    ip_address: str | None,
) -> DoctorPrescriptionItem:
    """Create a DRAFT or ISSUED structured prescription with audit & safe notification."""
    await _ensure_doctor_authorized_for_patient(
        db, doctor, payload.patient_user_id, ip_address
    )

    resolved_camp_id = payload.camp_id
    if payload.consultation_id is not None:
        consult = await _get_owned_consultation(
            db, doctor, payload.consultation_id, ip_address
        )
        if consult.patient_user_id != payload.patient_user_id:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Consultation belongs to a different patient.",
            )
        resolved_camp_id = resolved_camp_id or consult.camp_id
    elif resolved_camp_id is not None:
        await _ensure_doctor_assigned_to_camp(db, doctor, resolved_camp_id, ip_address)

    now = datetime.now(UTC)
    target_status = (
        PrescriptionStatus.DRAFT if payload.save_as_draft else PrescriptionStatus.ISSUED
    )
    expires_at = (
        now + timedelta(days=payload.expires_days)
        if payload.expires_days is not None
        else None
    )

    rx = Prescription(
        prescription_code=f"RX-{str(uuid4())[:8].upper()}",
        patient_user_id=payload.patient_user_id,
        doctor_user_id=doctor.id,
        consultation_id=payload.consultation_id,
        camp_id=resolved_camp_id,
        status=target_status,
        version_number=1,
        issued_at=now,
        expires_at=expires_at,
        general_instructions=(
            payload.general_instructions.strip()
            if payload.general_instructions and payload.general_instructions.strip()
            else None
        ),
        clinician_notes_encrypted=(
            encrypt_field(payload.clinician_notes.strip())
            if payload.clinician_notes and payload.clinician_notes.strip()
            else None
        ),
        items=_build_item_models(payload.items),
    )
    db.add(rx)
    await db.flush()

    if target_status == PrescriptionStatus.ISSUED:
        _record_version_snapshot(
            db,
            rx,
            version_number=1,
            status_value=PrescriptionStatus.ISSUED,
            edited_by_user_id=doctor.id,
            change_reason="Initial clinician prescription issued",
            recorded_at=now,
        )
        await notify_user(
            db,
            user_id=payload.patient_user_id,
            category=NotificationCategory.PRESCRIPTION,
            title="New Prescription Available",
            body=(
                f"Dr. {doctor.full_name} issued prescription {rx.prescription_code}. "
                "Open your Prescriptions portal to review full details."
            ),
        )
        audit_action = "PRESCRIPTION_ISSUED"
    else:
        audit_action = "PRESCRIPTION_DRAFT_CREATED"

    await record_audit(
        db,
        action=audit_action,
        resource_type="prescription",
        resource_id=str(rx.id),
        outcome="SUCCESS",
        actor_id=doctor.id,
        actor_role=doctor.role.value,
        ip_address=ip_address,
        detail=f"code={rx.prescription_code}, status={target_status.value}, items={len(rx.items)}",
    )
    await db.commit()

    loaded = (
        await db.execute(
            select(Prescription)
            .options(selectinload(Prescription.items))
            .where(Prescription.id == rx.id)
        )
    ).scalar_one()
    return await serialize_doctor_prescription(db, loaded)


async def update_draft_prescription(
    db: AsyncSession,
    doctor: User,
    prescription_id: UUID,
    payload: PrescriptionDraftUpdateRequest,
    ip_address: str | None,
) -> DoctorPrescriptionItem:
    """Allow edits strictly while prescription status is DRAFT."""
    rx = await _load_owned_rx_for_doctor(db, doctor, prescription_id, ip_address)
    if rx.status != PrescriptionStatus.DRAFT:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=(
                "Issued, amended, or cancelled prescriptions cannot be overwritten. "
                "Use the controlled amendment workflow."
            ),
        )

    if payload.consultation_id is not None:
        consult = await _get_owned_consultation(
            db, doctor, payload.consultation_id, ip_address
        )
        if consult.patient_user_id != rx.patient_user_id:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Consultation belongs to a different patient.",
            )
        rx.consultation_id = consult.id
        rx.camp_id = rx.camp_id or consult.camp_id

    if payload.general_instructions is not None:
        val = payload.general_instructions.strip()
        rx.general_instructions = val or None
    if payload.clinician_notes is not None:
        val = payload.clinician_notes.strip()
        rx.clinician_notes_encrypted = encrypt_field(val) if val else None
    if payload.expires_days is not None:
        rx.expires_at = datetime.now(UTC) + timedelta(days=payload.expires_days)
    if payload.items is not None:
        rx.items.clear()
        await db.flush()
        rx.items.extend(_build_item_models(payload.items))

    await record_audit(
        db,
        action="PRESCRIPTION_DRAFT_UPDATED",
        resource_type="prescription",
        resource_id=str(rx.id),
        outcome="SUCCESS",
        actor_id=doctor.id,
        actor_role=doctor.role.value,
        ip_address=ip_address,
        detail=f"code={rx.prescription_code}",
    )
    await db.commit()
    loaded = (
        await db.execute(
            select(Prescription)
            .options(selectinload(Prescription.items))
            .where(Prescription.id == rx.id)
        )
    ).scalar_one()
    return await serialize_doctor_prescription(db, loaded)


async def issue_draft_prescription(
    db: AsyncSession,
    doctor: User,
    prescription_id: UUID,
    ip_address: str | None,
) -> DoctorPrescriptionItem:
    """Finalize a DRAFT prescription into ISSUED status with snapshot & notification."""
    rx = await _load_owned_rx_for_doctor(db, doctor, prescription_id, ip_address)
    if rx.status != PrescriptionStatus.DRAFT:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Prescription is already in {rx.status.value} state.",
        )
    if not rx.items:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Add at least one validated medication before issuing.",
        )

    now = datetime.now(UTC)
    rx.status = PrescriptionStatus.ISSUED
    rx.issued_at = now
    rx.version_number = 1
    _record_version_snapshot(
        db,
        rx,
        version_number=1,
        status_value=PrescriptionStatus.ISSUED,
        edited_by_user_id=doctor.id,
        change_reason="Issued from clinical draft",
        recorded_at=now,
    )

    await notify_user(
        db,
        user_id=rx.patient_user_id,
        category=NotificationCategory.PRESCRIPTION,
        title="New Prescription Available",
        body=(
            f"Dr. {doctor.full_name} issued prescription {rx.prescription_code}. "
            "Open your Prescriptions portal to view medication instructions."
        ),
    )
    await record_audit(
        db,
        action="PRESCRIPTION_ISSUED",
        resource_type="prescription",
        resource_id=str(rx.id),
        outcome="SUCCESS",
        actor_id=doctor.id,
        actor_role=doctor.role.value,
        ip_address=ip_address,
        detail=f"code={rx.prescription_code}",
    )
    await db.commit()
    return await serialize_doctor_prescription(db, rx)


async def amend_prescription(
    db: AsyncSession,
    doctor: User,
    prescription_id: UUID,
    payload: PrescriptionAmendRequest,
    ip_address: str | None,
) -> DoctorPrescriptionItem:
    """Controlled amendment preserving every previous prescription version immutably."""
    rx = await _load_owned_rx_for_doctor(db, doctor, prescription_id, ip_address)
    if rx.status not in (PrescriptionStatus.ISSUED, PrescriptionStatus.AMENDED):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Cannot amend prescription in {rx.status.value} state.",
        )

    await ensure_prescription_baseline_version(db, rx)

    now = datetime.now(UTC)
    next_version = (rx.version_number or 1) + 1
    rx.status = PrescriptionStatus.AMENDED
    rx.version_number = next_version
    rx.amendment_reason = payload.amendment_reason
    rx.amended_at = now
    if payload.general_instructions is not None:
        val = payload.general_instructions.strip()
        rx.general_instructions = val or None
    if payload.clinician_notes is not None:
        val = payload.clinician_notes.strip()
        rx.clinician_notes_encrypted = encrypt_field(val) if val else None
    if payload.expires_days is not None:
        rx.expires_at = now + timedelta(days=payload.expires_days)

    rx.items.clear()
    await db.flush()
    rx.items.extend(_build_item_models(payload.items))
    await db.flush()

    _record_version_snapshot(
        db,
        rx,
        version_number=next_version,
        status_value=PrescriptionStatus.AMENDED,
        edited_by_user_id=doctor.id,
        change_reason=payload.amendment_reason,
        recorded_at=now,
    )

    await notify_user(
        db,
        user_id=rx.patient_user_id,
        category=NotificationCategory.PRESCRIPTION,
        title="Prescription Updated",
        body=(
            f"Dr. {doctor.full_name} amended prescription {rx.prescription_code}. "
            "Review the updated clinical instructions in your portal."
        ),
    )
    await record_audit(
        db,
        action="PRESCRIPTION_AMENDED",
        resource_type="prescription",
        resource_id=str(rx.id),
        outcome="SUCCESS",
        actor_id=doctor.id,
        actor_role=doctor.role.value,
        ip_address=ip_address,
        detail=f"code={rx.prescription_code}, v={next_version}, reason={payload.amendment_reason}",
    )
    await db.commit()
    loaded = (
        await db.execute(
            select(Prescription)
            .options(selectinload(Prescription.items))
            .where(Prescription.id == rx.id)
        )
    ).scalar_one()
    return await serialize_doctor_prescription(db, loaded)


async def cancel_prescription(
    db: AsyncSession,
    doctor: User,
    prescription_id: UUID,
    payload: PrescriptionCancelRequest,
    ip_address: str | None,
) -> DoctorPrescriptionItem:
    """Authorized clinician cancellation recording reason and preserving audit history."""
    rx = await _load_owned_rx_for_doctor(db, doctor, prescription_id, ip_address)
    if rx.status == PrescriptionStatus.CANCELLED:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Prescription is already cancelled.",
        )

    was_visible_to_patient = rx.status != PrescriptionStatus.DRAFT
    if was_visible_to_patient:
        await ensure_prescription_baseline_version(db, rx)

    now = datetime.now(UTC)
    next_version = (rx.version_number or 1) + 1
    rx.status = PrescriptionStatus.CANCELLED
    rx.version_number = next_version
    rx.cancellation_reason = payload.cancellation_reason
    rx.cancelled_at = now
    rx.cancelled_by_user_id = doctor.id

    _record_version_snapshot(
        db,
        rx,
        version_number=next_version,
        status_value=PrescriptionStatus.CANCELLED,
        edited_by_user_id=doctor.id,
        change_reason=f"Cancelled: {payload.cancellation_reason}",
        recorded_at=now,
    )

    if was_visible_to_patient:
        await notify_user(
            db,
            user_id=rx.patient_user_id,
            category=NotificationCategory.PRESCRIPTION,
            title="Prescription Cancelled",
            body=(
                f"Prescription {rx.prescription_code} has been cancelled by "
                f"Dr. {doctor.full_name}. Contact your medical team for questions."
            ),
        )

    await record_audit(
        db,
        action="PRESCRIPTION_CANCELLED",
        resource_type="prescription",
        resource_id=str(rx.id),
        outcome="SUCCESS",
        actor_id=doctor.id,
        actor_role=doctor.role.value,
        ip_address=ip_address,
        detail=f"code={rx.prescription_code}, reason={payload.cancellation_reason}",
    )
    await db.commit()
    return await serialize_doctor_prescription(db, rx)


async def _serialize_version_rows(
    db: AsyncSession, rows: list[PrescriptionVersion]
) -> list[PrescriptionVersionItem]:
    results: list[PrescriptionVersionItem] = []
    for row in rows:
        editor_name = None
        if row.edited_by_user_id:
            editor_name = (
                await db.execute(
                    select(User.full_name).where(User.id == row.edited_by_user_id)
                )
            ).scalar_one_or_none()
        raw_items = json.loads(row.items_snapshot_json) if row.items_snapshot_json else []
        results.append(
            PrescriptionVersionItem(
                id=row.id,
                prescription_id=row.prescription_id,
                version_number=row.version_number,
                status=row.status,
                general_instructions=row.general_instructions,
                items=[PrescriptionVersionItemSnapshot(**item) for item in raw_items],
                edited_by_user_id=row.edited_by_user_id,
                edited_by_name=editor_name,
                change_reason=row.change_reason,
                recorded_at=row.recorded_at,
            )
        )
    return results


async def list_prescription_versions_for_doctor(
    db: AsyncSession,
    doctor: User,
    prescription_id: UUID,
    ip_address: str | None,
) -> list[PrescriptionVersionItem]:
    rx = await _load_owned_rx_for_doctor(db, doctor, prescription_id, ip_address)
    await ensure_prescription_baseline_version(db, rx)
    await db.commit()
    rows = (
        (
            await db.execute(
                select(PrescriptionVersion)
                .where(PrescriptionVersion.prescription_id == rx.id)
                .order_by(desc(PrescriptionVersion.version_number))
            )
        )
        .scalars()
        .all()
    )
    return await _serialize_version_rows(db, list(rows))


async def list_prescription_versions_for_patient(
    db: AsyncSession,
    patient: User,
    prescription_id: UUID,
    ip_address: str | None,
) -> list[PrescriptionVersionItem]:
    rx = (
        await db.execute(
            select(Prescription)
            .options(selectinload(Prescription.items))
            .where(Prescription.id == prescription_id)
        )
    ).scalar_one_or_none()
    if rx is None or rx.patient_user_id != patient.id or rx.status == PrescriptionStatus.DRAFT:
        await record_audit(
            db,
            action="PATIENT_IDOR_BLOCKED",
            resource_type="prescription_version",
            resource_id=str(prescription_id),
            outcome="DENIED",
            actor_id=patient.id,
            actor_role=patient.role.value,
            ip_address=ip_address,
        )
        await db.commit()
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Access to this prescription version history is prohibited.",
        )

    await ensure_prescription_baseline_version(db, rx)
    await db.commit()
    rows = (
        (
            await db.execute(
                select(PrescriptionVersion)
                .where(PrescriptionVersion.prescription_id == rx.id)
                .order_by(desc(PrescriptionVersion.version_number))
            )
        )
        .scalars()
        .all()
    )
    return await _serialize_version_rows(db, list(rows))


async def list_doctor_prescriptions_filtered(
    db: AsyncSession,
    doctor: User,
    *,
    patient_user_id: UUID | None = None,
    status_filter: PrescriptionStatus | None = None,
    date_from: date | None = None,
    date_to: date | None = None,
    search: str = "",
) -> list[DoctorPrescriptionItem]:
    stmt = (
        select(Prescription)
        .options(selectinload(Prescription.items))
        .where(Prescription.doctor_user_id == doctor.id)
        .order_by(desc(Prescription.issued_at))
    )
    if patient_user_id is not None:
        stmt = stmt.where(Prescription.patient_user_id == patient_user_id)
    rows = (await db.execute(stmt)).scalars().all()

    results: list[DoctorPrescriptionItem] = []
    q = search.strip().lower()
    for p in rows:
        item = await serialize_doctor_prescription(db, p)
        if status_filter is not None and item.status != status_filter:
            continue
        eff_date = item.issued_at.date()
        if date_from is not None and eff_date < date_from:
            continue
        if date_to is not None and eff_date > date_to:
            continue
        if q:
            hay = " ".join(
                [
                    item.prescription_code,
                    item.patient_name,
                    item.patient_code,
                    *(m.medication_name for m in item.items),
                ]
            ).lower()
            if q not in hay:
                continue
        results.append(item)
    return results


async def list_doctor_patient_medication_history(
    db: AsyncSession,
    doctor: User,
    patient_user_id: UUID,
    ip_address: str | None,
    *,
    status_filter: PrescriptionStatus | None = None,
) -> list[DoctorPrescriptionItem]:
    """Authorized clinician view of an eligible patient's issued/amended/cancelled meds."""
    await _ensure_doctor_authorized_for_patient(db, doctor, patient_user_id, ip_address)
    rows = (
        (
            await db.execute(
                select(Prescription)
                .options(selectinload(Prescription.items))
                .where(
                    Prescription.patient_user_id == patient_user_id,
                    Prescription.status != PrescriptionStatus.DRAFT,
                )
                .order_by(desc(Prescription.issued_at))
            )
        )
        .scalars()
        .all()
    )
    results: list[DoctorPrescriptionItem] = []
    for p in rows:
        serialized = await serialize_doctor_prescription(
            db, p, include_clinician_notes=(p.doctor_user_id == doctor.id)
        )
        if status_filter is not None and serialized.status != status_filter:
            continue
        results.append(serialized)
    return results


async def list_patient_prescriptions_filtered(
    db: AsyncSession,
    patient: User,
    *,
    status_filter: PrescriptionStatus | None = None,
    date_from: date | None = None,
    date_to: date | None = None,
) -> list[PatientPrescriptionItem]:
    """List patient-visible (non-DRAFT) prescriptions excluding internal clinician notes."""
    rows = (
        (
            await db.execute(
                select(Prescription)
                .options(selectinload(Prescription.items))
                .where(
                    Prescription.patient_user_id == patient.id,
                    Prescription.status != PrescriptionStatus.DRAFT,
                )
                .order_by(desc(Prescription.issued_at))
            )
        )
        .scalars()
        .all()
    )
    results: list[PatientPrescriptionItem] = []
    for p in rows:
        item = await serialize_patient_prescription(db, p)
        if status_filter is not None and item.status != status_filter:
            continue
        eff_date = item.issued_at.date()
        if date_from is not None and eff_date < date_from:
            continue
        if date_to is not None and eff_date > date_to:
            continue
        results.append(item)
    return results


def render_printable_prescription_html(
    *,
    prescription_code: str,
    status_value: str,
    version_number: int,
    issued_at: datetime,
    expires_at: datetime | None,
    doctor_name: str | None,
    doctor_specialization: str | None,
    doctor_license_masked: str | None,
    patient_name: str,
    patient_code: str,
    camp_title: str | None,
    general_instructions: str | None,
    cancellation_reason: str | None,
    amendment_reason: str | None,
    items: list[dict],
) -> str:
    """Render an accessible A4-friendly HTML prescription document without secrets."""
    esc = html.escape
    rows_html = []
    for idx, m in enumerate(items, start=1):
        strength_part = f" ({esc(m['strength'])})" if m.get("strength") else ""
        form_part = f" · {esc(m['formulation'])}" if m.get("formulation") else ""
        qty_part = esc(m.get("quantity") or "Per duration")
        instr_part = esc(m.get("instructions") or "Take as directed by physician")
        rows_html.append(
            "<tr>"
            f"<td>{idx}</td>"
            f"<td><strong>{esc(m['medication_name'])}</strong>{strength_part}{form_part}</td>"
            f"<td>{esc(m['dosage'])}</td>"
            f"<td>{esc(m.get('route') or 'Oral')}</td>"
            f"<td>{esc(m['frequency'])}</td>"
            f"<td>{m['duration_days']} days</td>"
            f"<td>{qty_part}</td>"
            f"<td>{instr_part}</td>"
            "</tr>"
        )
    reason_banner = ""
    if cancellation_reason:
        reason_banner = (
            f'<div class="banner cancel"><strong>CANCELLED:</strong> '
            f"{esc(cancellation_reason)}</div>"
        )
    elif amendment_reason:
        reason_banner = (
            f'<div class="banner amend"><strong>AMENDED (v{version_number}):</strong> '
            f"{esc(amendment_reason)}</div>"
        )

    expiry_html = (
        f'<div class="meta">Valid Until: {esc(expires_at.date().isoformat())}</div>'
        if expires_at
        else ""
    )
    instr_html = (
        f'<div class="box" style="margin-top:14px">'
        f"<strong>Follow-Up &amp; Counseling Instructions:</strong><br />"
        f"{esc(general_instructions)}</div>"
        if general_instructions
        else ""
    )
    rows_html_str = "".join(rows_html)

    return f"""<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta
  http-equiv="Content-Security-Policy"
  content="default-src 'none'; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none';"
/>
<title>Prescription {esc(prescription_code)}</title>
<style>
  @page {{ size: A4; margin: 18mm; }}
  body {{ font-family: Arial, sans-serif; color: #0f172a; margin: 24px; line-height: 1.45; }}
  .header {{ display: flex; justify-content: space-between;
    border-bottom: 2px solid #0f172a; padding-bottom: 12px; margin-bottom: 16px; }}
  .brand {{ font-size: 18px; font-weight: 700; }}
  .meta {{ font-size: 12px; color: #334155; }}
  .grid {{ display: grid; grid-template-columns: 1fr 1fr;
    gap: 12px; margin-bottom: 16px; font-size: 13px; }}
  .box {{ border: 1px solid #cbd5e1; padding: 10px; border-radius: 6px; }}
  .status {{ display: inline-block; padding: 3px 8px;
    border: 1px solid #0f172a; font-weight: 700; font-size: 12px; border-radius: 4px; }}
  .banner {{ padding: 10px; border-radius: 6px;
    margin-bottom: 14px; font-size: 13px; border: 1px solid #94a3b8; }}
  .banner.cancel {{ background: #fee2e2; border-color: #b91c1c; }}
  .banner.amend {{ background: #fef3c7; border-color: #b45309; }}
  table {{ width: 100%; border-collapse: collapse; margin-top: 10px; font-size: 12px; }}
  th, td {{ border: 1px solid #cbd5e1; padding: 8px; text-align: left; vertical-align: top; }}
  th {{ background: #f1f5f9; }}
  .footer {{ margin-top: 24px; border-top: 1px solid #cbd5e1;
    padding-top: 12px; font-size: 11px; color: #475569; }}
</style>
</head>
<body>
  <div class="header">
    <div>
      <div class="brand">PulseCamp Health — Clinician Prescription Document</div>
      <div class="meta">Camp: {esc(camp_title or 'Community Health Camp')}</div>
    </div>
    <div style="text-align:right">
      <div class="status">{esc(status_value)} · v{version_number}</div>
      <div class="meta">Ref: {esc(prescription_code)}</div>
      <div class="meta">Issued: {esc(issued_at.isoformat())}</div>
      {expiry_html}
    </div>
  </div>
  {reason_banner}
  <div class="grid">
    <div class="box">
      <strong>Patient</strong><br />
      Name: {esc(patient_name)}<br />
      Patient Code: {esc(patient_code)}
    </div>
    <div class="box">
      <strong>Prescribing Clinician</strong><br />
      {esc(doctor_name or 'Attending Physician')}<br />
      {esc(doctor_specialization or 'General Clinical Care')}<br />
      License Ref: {esc(doctor_license_masked or 'Verified Clinician Record')}
    </div>
  </div>
  <table>
    <thead>
      <tr>
        <th>#</th><th>Medication</th><th>Dosage</th><th>Route</th>
        <th>Frequency</th><th>Duration</th><th>Quantity</th><th>Instructions</th>
      </tr>
    </thead>
    <tbody>{rows_html_str}</tbody>
  </table>
  {instr_html}
  <div class="footer">
    Notice: Clinician-authored medication order recorded in SCHCMS. Questions regarding dosage,
    substitutions, or administration should be confirmed with an authorized healthcare professional.
  </div>
</body>
</html>"""
