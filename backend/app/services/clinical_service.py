"""Step 15 clinical documentation, vitals, versioning, documents, and follow-up services."""

import hashlib
import math
import secrets
from datetime import UTC, date, datetime
from pathlib import Path
from uuid import UUID, uuid4

from fastapi import HTTPException, UploadFile, status
from sqlalchemy import desc, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.config import get_settings
from app.core.security import decrypt_bytes, decrypt_field, encrypt_bytes, encrypt_field
from app.models import (
    Appointment,
    AppointmentStatus,
    AttendanceStatus,
    CampDoctorAssignment,
    CampRegistration,
    ClinicalDocument,
    ClinicalDocumentCategory,
    Consultation,
    ConsultationStatus,
    DocumentAccessAction,
    DocumentAccessAudit,
    FollowUpRecord,
    FollowUpStatus,
    HealthCamp,
    MedicalRecord,
    MedicalRecordVersion,
    NotificationCategory,
    Prescription,
    PrescriptionStatus,
    RegistrationStatus,
    User,
    VitalSignMeasurement,
)
from app.schemas.clinical import (
    ClinicalDocumentItem,
    ConsultationClinicalDraftRequest,
    ConsultationCompleteRequest,
    FollowUpCreateRequest,
    FollowUpItem,
    FollowUpUpdateRequest,
    MedicalRecordVersionedItem,
    MedicalRecordVersionItem,
    PaginatedMedicalRecordsResponse,
    PatientMedicalTimelineResponse,
    StructuredConsultationDetail,
    TimelineEventItem,
    VitalSignMeasurementItem,
    VitalSignsCreateRequest,
)
from app.services.audit_service import record_audit
from app.services.doctor_service import (
    _deny_idor,
    _ensure_doctor_assigned_to_camp,
    _ensure_doctor_authorized_for_patient,
    _get_owned_consultation,
)
from app.services.notification_service import notify_user
from app.services.storage_service import get_clinical_storage_backend, validate_storage_key


async def _get_authorized_patient_ids(db: AsyncSession, doctor_id: UUID) -> set[UUID]:
    """Collect distinct patient IDs linked to this doctor via care or assigned camps."""
    appt_ids = (
        await db.execute(
            select(Appointment.patient_user_id).where(
                Appointment.doctor_user_id == doctor_id
            )
        )
    ).scalars().all()
    consult_ids = (
        await db.execute(
            select(Consultation.patient_user_id).where(
                Consultation.doctor_user_id == doctor_id
            )
        )
    ).scalars().all()
    record_ids = (
        await db.execute(
            select(MedicalRecord.patient_user_id).where(
                MedicalRecord.assigned_doctor_id == doctor_id
            )
        )
    ).scalars().all()
    camp_reg_ids = (
        await db.execute(
            select(CampRegistration.patient_user_id)
            .join(
                CampDoctorAssignment,
                CampDoctorAssignment.camp_id == CampRegistration.camp_id,
            )
            .where(
                CampDoctorAssignment.doctor_user_id == doctor_id,
                CampRegistration.status != RegistrationStatus.CANCELLED,
            )
        )
    ).scalars().all()
    return set(appt_ids) | set(consult_ids) | set(record_ids) | set(camp_reg_ids)


ALLOWED_CONSULTATION_TRANSITIONS: dict[ConsultationStatus, set[ConsultationStatus]] = {
    ConsultationStatus.SCHEDULED: {
        ConsultationStatus.CHECKED_IN,
        ConsultationStatus.IN_PROGRESS,
        ConsultationStatus.CANCELLED,
    },
    ConsultationStatus.CHECKED_IN: {
        ConsultationStatus.IN_PROGRESS,
        ConsultationStatus.CANCELLED,
    },
    ConsultationStatus.IN_PROGRESS: {
        ConsultationStatus.DOCUMENTATION_PENDING,
        ConsultationStatus.COMPLETED,
        ConsultationStatus.FOLLOW_UP_NEEDED,
        ConsultationStatus.CANCELLED,
    },
    ConsultationStatus.DOCUMENTATION_PENDING: {
        ConsultationStatus.IN_PROGRESS,
        ConsultationStatus.COMPLETED,
        ConsultationStatus.FOLLOW_UP_NEEDED,
        ConsultationStatus.CANCELLED,
    },
    ConsultationStatus.COMPLETED: set(),
    ConsultationStatus.FOLLOW_UP_NEEDED: set(),
    ConsultationStatus.CANCELLED: set(),
}

_ALLOWED_EXTENSION_MIME_MAP: dict[str, set[str]] = {
    ".pdf": {"application/pdf"},
    ".png": {"image/png"},
    ".jpg": {"image/jpeg"},
    ".jpeg": {"image/jpeg"},
    ".webp": {"image/webp"},
    ".txt": {"text/plain"},
}


def generate_clinical_reference(prefix: str) -> str:
    """Generate a compact human-readable clinical reference identifier."""
    return f"{prefix}-{secrets.token_hex(4).upper()}"


def compute_bmi(height_cm: float | None, weight_kg: float | None) -> float | None:
    """Compute BMI strictly when valid positive height and weight are provided."""
    if height_cm is None or weight_kg is None or height_cm <= 0 or weight_kg <= 0:
        return None
    height_m = height_cm / 100.0
    return round(weight_kg / (height_m * height_m), 1)


def _get_effective_settings():
    from app.main import app as fastapi_app

    override = fastapi_app.dependency_overrides.get(get_settings)
    return override() if override is not None else get_settings()


def get_clinical_storage_root() -> Path:
    """Return resolved private directory for encrypted medical document storage."""
    settings = _get_effective_settings()
    raw = Path(settings.clinical_storage_dir)
    if not raw.is_absolute():
        raw = Path(__file__).resolve().parents[2] / raw
    raw.mkdir(parents=True, exist_ok=True)
    return raw.resolve()


def _resolve_safe_storage_path(storage_key: str) -> Path:
    """Resolve storage path strictly inside private clinical storage root."""
    if "/" in storage_key or "\\" in storage_key or ".." in storage_key:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid document storage key.",
        )
    root = get_clinical_storage_root()
    candidate = (root / storage_key).resolve()
    if root not in candidate.parents:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Unsafe document storage path rejected.",
        )
    return candidate


async def read_upload_bounded(file: UploadFile, max_bytes: int | None = None) -> bytes:
    """Read an uploaded file in bounded 64KB chunks to prevent memory exhaustion."""
    limit = (
        max_bytes
        if max_bytes is not None
        else _get_effective_settings().clinical_max_document_bytes
    )
    chunks: list[bytes] = []
    total = 0
    chunk_size = 64 * 1024
    while True:
        chunk = await file.read(chunk_size)
        if not chunk:
            break
        total += len(chunk)
        if total > limit:
            raise HTTPException(
                status_code=status.HTTP_413_CONTENT_TOO_LARGE,
                detail=f"Document exceeds maximum allowed size of {limit // (1024 * 1024)} MB.",
            )
        chunks.append(chunk)
    return b"".join(chunks)


def _sanitize_and_validate_upload(
    filename: str | None,
    raw_bytes: bytes,
    claimed_content_type: str | None,
) -> tuple[str, str]:
    """Validate uploaded clinical file extension, size, and magic-byte signature."""
    settings = _get_effective_settings()
    if not raw_bytes:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Uploaded file is empty.",
        )
    if len(raw_bytes) > settings.clinical_max_document_bytes:
        raise HTTPException(
            status_code=status.HTTP_413_CONTENT_TOO_LARGE,
            detail=(
                f"Document exceeds maximum allowed size of "
                f"{settings.clinical_max_document_bytes // (1024 * 1024)} MB."
            ),
        )
    if raw_bytes.startswith((b"MZ", b"\x7fELF", b"#!")):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Executable payloads are rejected.",
        )

    safe_name = Path(filename or "").name.strip()
    if not safe_name or safe_name.startswith("."):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="A valid file name with an allowed clinical extension is required.",
        )
    ext = Path(safe_name).suffix.lower()
    if ext not in _ALLOWED_EXTENSION_MIME_MAP:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Unsupported file type. Allowed formats: PDF, PNG, JPEG, WEBP, TXT.",
        )

    detected_mime: str | None = None
    if raw_bytes.startswith(b"%PDF-"):
        detected_mime = "application/pdf"
    elif raw_bytes.startswith(b"\x89PNG\r\n\x1a\n"):
        detected_mime = "image/png"
    elif raw_bytes.startswith(b"\xff\xd8\xff"):
        detected_mime = "image/jpeg"
    elif len(raw_bytes) >= 12 and raw_bytes[:4] == b"RIFF" and raw_bytes[8:12] == b"WEBP":
        detected_mime = "image/webp"
    elif ext == ".txt":
        if b"\x00" in raw_bytes:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Binary data rejected inside .txt medical document.",
            )
        try:
            decoded_txt = raw_bytes.decode("utf-8")
        except UnicodeDecodeError as exc:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Text document must be valid UTF-8.",
            ) from exc
        lower_sample = decoded_txt.lstrip().lower()
        if lower_sample.startswith(
            ("<script", "<html", "<!doctype html", "<?xml", "<?php", "<svg")
        ):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="HTML/script payloads are not permitted in text clinical documents.",
            )
        detected_mime = "text/plain"

    if detected_mime is None or detected_mime not in _ALLOWED_EXTENSION_MIME_MAP[ext]:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="File binary signature does not match its declared clinical file extension.",
        )
    if (
        claimed_content_type
        and claimed_content_type != "application/octet-stream"
        and claimed_content_type.split(";")[0].strip().lower() != detected_mime
    ):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Uploaded MIME type does not match verified file content.",
        )

    return safe_name[:160], detected_mime


async def _user_display_name(db: AsyncSession, user_id: UUID | None) -> str | None:
    if user_id is None:
        return None
    return (
        await db.execute(select(User.full_name).where(User.id == user_id))
    ).scalar_one_or_none()


async def _camp_title(db: AsyncSession, camp_id: UUID | None) -> str | None:
    if camp_id is None:
        return None
    return (
        await db.execute(select(HealthCamp.title).where(HealthCamp.id == camp_id))
    ).scalar_one_or_none()


async def _patient_identity(db: AsyncSession, patient_user_id: UUID) -> tuple[str, str]:
    from app.models import PatientProfile

    user = (
        await db.execute(select(User).where(User.id == patient_user_id))
    ).scalar_one_or_none()
    profile = (
        await db.execute(
            select(PatientProfile).where(PatientProfile.user_id == patient_user_id)
        )
    ).scalar_one_or_none()
    return (
        user.full_name if user else "Unknown Patient",
        profile.patient_code if profile else "N/A",
    )


async def _serialize_vitals(
    db: AsyncSession, item: VitalSignMeasurement
) -> VitalSignMeasurementItem:
    return VitalSignMeasurementItem(
        id=item.id,
        patient_user_id=item.patient_user_id,
        consultation_id=item.consultation_id,
        camp_id=item.camp_id,
        camp_title=await _camp_title(db, item.camp_id),
        recorded_by_user_id=item.recorded_by_user_id,
        recorded_by_name=await _user_display_name(db, item.recorded_by_user_id),
        systolic_bp=item.systolic_bp,
        diastolic_bp=item.diastolic_bp,
        heart_rate_bpm=item.heart_rate_bpm,
        temperature_c=item.temperature_c,
        respiratory_rate=item.respiratory_rate,
        spo2_percent=item.spo2_percent,
        height_cm=item.height_cm,
        weight_kg=item.weight_kg,
        bmi=item.bmi,
        notes=item.notes,
        recorded_at=item.recorded_at,
    )


async def _serialize_record_versioned(
    db: AsyncSession,
    record: MedicalRecord,
    viewer_doctor_id: UUID | None,
) -> MedicalRecordVersionedItem:
    p_name, p_code = await _patient_identity(db, record.patient_user_id)
    summary = decrypt_field(record.encrypted_summary) or ""
    return MedicalRecordVersionedItem(
        id=record.id,
        record_reference=record.record_reference,
        patient_user_id=record.patient_user_id,
        patient_name=p_name,
        patient_code=p_code,
        assigned_doctor_id=record.assigned_doctor_id,
        doctor_name=await _user_display_name(db, record.assigned_doctor_id),
        camp_id=record.camp_id,
        camp_title=await _camp_title(db, record.camp_id),
        consultation_id=record.consultation_id,
        record_type=record.record_type,
        title=record.title,
        summary=summary,
        observations=decrypt_field(record.observations_encrypted),
        diagnosis=decrypt_field(record.diagnosis_encrypted),
        follow_up_instructions=record.follow_up_instructions,
        document_name=record.document_name,
        version_number=record.version_number,
        is_finalized=record.is_finalized,
        amended_at=record.amended_at,
        recorded_at=record.recorded_at or record.created_at,
        can_amend=viewer_doctor_id is not None and record.assigned_doctor_id == viewer_doctor_id,
    )


async def _serialize_document(
    db: AsyncSession, doc: ClinicalDocument
) -> ClinicalDocumentItem:
    p_name, p_code = await _patient_identity(db, doc.patient_user_id)
    return ClinicalDocumentItem(
        id=doc.id,
        document_reference=doc.document_reference,
        patient_user_id=doc.patient_user_id,
        patient_name=p_name,
        patient_code=p_code,
        medical_record_id=doc.medical_record_id,
        consultation_id=doc.consultation_id,
        camp_id=doc.camp_id,
        camp_title=await _camp_title(db, doc.camp_id),
        uploaded_by_user_id=doc.uploaded_by_user_id,
        uploaded_by_name=await _user_display_name(db, doc.uploaded_by_user_id),
        category=doc.category,
        title=doc.title,
        original_filename=doc.original_filename,
        mime_type=doc.mime_type,
        size_bytes=doc.size_bytes,
        sha256_checksum=doc.sha256_checksum,
        notes=decrypt_field(doc.notes_encrypted),
        created_at=doc.created_at,
    )


async def _serialize_follow_up(db: AsyncSession, fu: FollowUpRecord) -> FollowUpItem:
    p_name, p_code = await _patient_identity(db, fu.patient_user_id)
    return FollowUpItem(
        id=fu.id,
        follow_up_reference=fu.follow_up_reference,
        patient_user_id=fu.patient_user_id,
        patient_name=p_name,
        patient_code=p_code,
        doctor_user_id=fu.doctor_user_id,
        doctor_name=await _user_display_name(db, fu.doctor_user_id),
        consultation_id=fu.consultation_id,
        camp_id=fu.camp_id,
        camp_title=await _camp_title(db, fu.camp_id),
        linked_appointment_id=fu.linked_appointment_id,
        category=fu.category,
        follow_up_date=fu.follow_up_date,
        instructions=fu.instructions,
        status=fu.status,
        reminder_sent_at=fu.reminder_sent_at,
        created_at=fu.created_at,
    )


async def ensure_initial_record_version(
    db: AsyncSession, record: MedicalRecord
) -> None:
    """Create baseline v1 immutable snapshot when legacy or new record has no version yet."""
    existing = (
        await db.execute(
            select(MedicalRecordVersion.id).where(
                MedicalRecordVersion.medical_record_id == record.id
            )
        )
    ).first()
    if existing is not None:
        return
    db.add(
        MedicalRecordVersion(
            medical_record_id=record.id,
            version_number=1,
            title=record.title,
            encrypted_summary=record.encrypted_summary,
            observations_encrypted=record.observations_encrypted,
            diagnosis_encrypted=record.diagnosis_encrypted,
            follow_up_instructions=record.follow_up_instructions,
            edited_by_user_id=record.assigned_doctor_id,
            amendment_reason="Initial finalized medical record",
            recorded_at=record.recorded_at or record.created_at or datetime.now(UTC),
        )
    )
    await db.flush()


def _apply_structured_draft_fields(
    consult: Consultation, payload: ConsultationClinicalDraftRequest
) -> None:
    """Persist structured encrypted clinical sections cleanly onto Consultation."""
    if payload.chief_complaint is not None:
        consult.chief_complaint = payload.chief_complaint.strip() or None
    if payload.history_present_illness is not None:
        val = payload.history_present_illness.strip()
        consult.history_present_illness_encrypted = encrypt_field(val) if val else None
    if payload.medical_history is not None:
        val = payload.medical_history.strip()
        consult.medical_history_encrypted = encrypt_field(val) if val else None
    if payload.allergies is not None:
        val = payload.allergies.strip()
        consult.allergies_encrypted = encrypt_field(val) if val else None
    if payload.observations is not None:
        val = payload.observations.strip()
        consult.observations_encrypted = encrypt_field(val) if val else None
    if payload.exam_notes is not None:
        val = payload.exam_notes.strip()
        consult.exam_notes_encrypted = encrypt_field(val) if val else None
    if payload.assessment is not None:
        val = payload.assessment.strip()
        consult.assessment_encrypted = encrypt_field(val) if val else None
    if payload.diagnosis is not None:
        val = payload.diagnosis.strip()
        consult.diagnosis_encrypted = encrypt_field(val) if val else None
    if payload.treatment_notes is not None:
        val = payload.treatment_notes.strip()
        consult.treatment_notes_encrypted = encrypt_field(val) if val else None
    if payload.referral_notes is not None:
        val = payload.referral_notes.strip()
        consult.referral_notes_encrypted = encrypt_field(val) if val else None
    if payload.follow_up_instructions is not None:
        consult.follow_up_instructions = payload.follow_up_instructions.strip() or None
    if payload.follow_up_date is not None:
        consult.follow_up_date = payload.follow_up_date


async def build_structured_consultation_detail(
    db: AsyncSession,
    doctor: User,
    consultation_id: UUID,
    ip_address: str | None,
) -> StructuredConsultationDetail:
    """Load complete structured clinical workspace for one doctor-owned consultation."""
    consult = await _get_owned_consultation(db, doctor, consultation_id, ip_address)
    p_name, p_code = await _patient_identity(db, consult.patient_user_id)

    vitals_rows = (
        (
            await db.execute(
                select(VitalSignMeasurement)
                .where(VitalSignMeasurement.consultation_id == consult.id)
                .order_by(desc(VitalSignMeasurement.recorded_at))
            )
        )
        .scalars()
        .all()
    )
    vitals_history = [await _serialize_vitals(db, v) for v in vitals_rows]

    rec_rows = (
        (
            await db.execute(
                select(MedicalRecord)
                .where(MedicalRecord.consultation_id == consult.id)
                .order_by(desc(MedicalRecord.recorded_at), desc(MedicalRecord.created_at))
            )
        )
        .scalars()
        .all()
    )
    records = [await _serialize_record_versioned(db, r, doctor.id) for r in rec_rows]

    doc_rows = (
        (
            await db.execute(
                select(ClinicalDocument)
                .where(ClinicalDocument.consultation_id == consult.id)
                .order_by(desc(ClinicalDocument.created_at))
            )
        )
        .scalars()
        .all()
    )
    docs = [await _serialize_document(db, d) for d in doc_rows]

    fu_rows = (
        (
            await db.execute(
                select(FollowUpRecord)
                .where(FollowUpRecord.consultation_id == consult.id)
                .order_by(desc(FollowUpRecord.created_at))
            )
        )
        .scalars()
        .all()
    )
    follow_ups = [await _serialize_follow_up(db, f) for f in fu_rows]

    return StructuredConsultationDetail(
        id=consult.id,
        consultation_reference=consult.consultation_reference,
        camp_id=consult.camp_id,
        camp_title=await _camp_title(db, consult.camp_id),
        appointment_id=consult.appointment_id,
        patient_user_id=consult.patient_user_id,
        patient_name=p_name,
        patient_code=p_code,
        doctor_user_id=consult.doctor_user_id,
        doctor_name=await _user_display_name(db, consult.doctor_user_id),
        status=consult.status,
        consulted_at=consult.consulted_at,
        started_at=consult.started_at,
        completed_at=consult.completed_at,
        chief_complaint=consult.chief_complaint,
        history_present_illness=decrypt_field(consult.history_present_illness_encrypted),
        medical_history=decrypt_field(consult.medical_history_encrypted),
        allergies=decrypt_field(consult.allergies_encrypted),
        observations=decrypt_field(consult.observations_encrypted),
        exam_notes=decrypt_field(consult.exam_notes_encrypted),
        assessment=decrypt_field(consult.assessment_encrypted),
        diagnosis=decrypt_field(consult.diagnosis_encrypted),
        treatment_notes=decrypt_field(consult.treatment_notes_encrypted),
        referral_notes=decrypt_field(consult.referral_notes_encrypted),
        follow_up_instructions=consult.follow_up_instructions,
        follow_up_date=consult.follow_up_date,
        latest_vitals=vitals_history[0] if vitals_history else None,
        vitals_history=vitals_history,
        medical_records=records,
        documents=docs,
        follow_ups=follow_ups,
    )


async def start_structured_consultation(
    db: AsyncSession,
    doctor: User,
    consultation_id: UUID,
    ip_address: str | None,
) -> StructuredConsultationDetail:
    """Transition a consultation cleanly into IN_PROGRESS and stamp started_at."""
    consult = await _get_owned_consultation(db, doctor, consultation_id, ip_address)
    if consult.status in (
        ConsultationStatus.COMPLETED,
        ConsultationStatus.FOLLOW_UP_NEEDED,
        ConsultationStatus.CANCELLED,
    ):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Cannot start consultation in {consult.status.value} state.",
        )
    if not consult.consultation_reference:
        consult.consultation_reference = generate_clinical_reference("CON")
    if consult.status != ConsultationStatus.IN_PROGRESS:
        consult.status = ConsultationStatus.IN_PROGRESS
    if consult.started_at is None:
        consult.started_at = datetime.now(UTC)

    await record_audit(
        db,
        action="DOCTOR_CONSULTATION_STARTED",
        resource_type="consultation",
        resource_id=str(consult.id),
        outcome="SUCCESS",
        actor_id=doctor.id,
        actor_role=doctor.role.value,
        ip_address=ip_address,
    )
    await db.commit()
    return await build_structured_consultation_detail(db, doctor, consult.id, ip_address)


async def save_consultation_draft(
    db: AsyncSession,
    doctor: User,
    consultation_id: UUID,
    payload: ConsultationClinicalDraftRequest,
    ip_address: str | None,
) -> StructuredConsultationDetail:
    """Save structured clinical draft sections while consultation remains open."""
    consult = await _get_owned_consultation(db, doctor, consultation_id, ip_address)
    if consult.status in (
        ConsultationStatus.COMPLETED,
        ConsultationStatus.FOLLOW_UP_NEEDED,
        ConsultationStatus.CANCELLED,
    ):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Finalized or cancelled consultations cannot be modified directly.",
        )
    if not consult.consultation_reference:
        consult.consultation_reference = generate_clinical_reference("CON")
    if consult.started_at is None:
        consult.started_at = datetime.now(UTC)

    _apply_structured_draft_fields(consult, payload)

    if payload.status is not None:
        next_status = ConsultationStatus(payload.status)
        if next_status != consult.status:
            allowed = ALLOWED_CONSULTATION_TRANSITIONS.get(consult.status, set())
            if next_status not in allowed:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail=(
                        f"Invalid consultation transition from {consult.status.value} "
                        f"to {next_status.value}."
                    ),
                )
            consult.status = next_status
    elif consult.status in (ConsultationStatus.SCHEDULED, ConsultationStatus.CHECKED_IN):
        consult.status = ConsultationStatus.IN_PROGRESS

    await record_audit(
        db,
        action="DOCTOR_CONSULTATION_DRAFT_SAVED",
        resource_type="consultation",
        resource_id=str(consult.id),
        outcome="SUCCESS",
        actor_id=doctor.id,
        actor_role=doctor.role.value,
        ip_address=ip_address,
    )
    await db.commit()
    return await build_structured_consultation_detail(db, doctor, consult.id, ip_address)


async def complete_structured_consultation(
    db: AsyncSession,
    doctor: User,
    consultation_id: UUID,
    payload: ConsultationCompleteRequest,
    ip_address: str | None,
) -> StructuredConsultationDetail:
    """Finalize consultation with explicit confirmation, summary MedicalRecord v1 & follow-up."""
    consult = await _get_owned_consultation(db, doctor, consultation_id, ip_address)
    if consult.status in (
        ConsultationStatus.COMPLETED,
        ConsultationStatus.FOLLOW_UP_NEEDED,
        ConsultationStatus.CANCELLED,
    ):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Consultation is already {consult.status.value}.",
        )
    if not payload.confirm_completion:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Explicit confirm_completion=true is required to finalize consultation.",
        )

    if not consult.consultation_reference:
        consult.consultation_reference = generate_clinical_reference("CON")
    if consult.started_at is None:
        consult.started_at = datetime.now(UTC)
    _apply_structured_draft_fields(consult, payload)

    obs = decrypt_field(consult.observations_encrypted)
    diag = decrypt_field(consult.diagnosis_encrypted)
    assess = decrypt_field(consult.assessment_encrypted)
    treat = decrypt_field(consult.treatment_notes_encrypted)
    if not any((obs, diag, assess, treat)):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=(
                "Record clinical observations, assessment, diagnosis, or treatment plan "
                "before finalizing consultation."
            ),
        )

    outcome = ConsultationStatus(payload.outcome_status)
    consult.status = outcome
    consult.completed_at = datetime.now(UTC)

    if consult.appointment_id is not None:
        appt = (
            await db.execute(
                select(Appointment).where(Appointment.id == consult.appointment_id)
            )
        ).scalar_one_or_none()
        if appt is not None and appt.status == AppointmentStatus.UPCOMING:
            appt.status = AppointmentStatus.COMPLETED
            appt.attendance_status = AttendanceStatus.ATTENDED

    if payload.create_summary_record:
        existing_summary = (
            await db.execute(
                select(MedicalRecord.id).where(
                    MedicalRecord.consultation_id == consult.id,
                    MedicalRecord.record_type == "CONSULTATION_SUMMARY",
                )
            )
        ).first()
        if existing_summary is None:
            summary_parts = [
                part
                for part in (
                    f"Complaint: {consult.chief_complaint}"
                    if consult.chief_complaint
                    else None,
                    f"Assessment: {assess}" if assess else None,
                    f"Treatment Plan: {treat}" if treat else None,
                    f"Observations: {obs}" if obs else None,
                )
                if part
            ]
            summary_text = (
                " | ".join(summary_parts) or "Completed structured clinical consultation."
            )
            enc_summary = encrypt_field(summary_text)
            assert enc_summary is not None
            rec = MedicalRecord(
                record_reference=generate_clinical_reference("REC"),
                patient_user_id=consult.patient_user_id,
                assigned_doctor_id=doctor.id,
                camp_id=consult.camp_id,
                consultation_id=consult.id,
                record_type="CONSULTATION_SUMMARY",
                title=(
                    payload.summary_record_title.strip()
                    if payload.summary_record_title and payload.summary_record_title.strip()
                    else (
                        f"Consultation Summary: {consult.chief_complaint[:80]}"
                        if consult.chief_complaint
                        else "Consultation Summary"
                    )
                ),
                encrypted_summary=enc_summary,
                observations_encrypted=consult.observations_encrypted,
                diagnosis_encrypted=consult.diagnosis_encrypted,
                follow_up_instructions=consult.follow_up_instructions,
                recorded_at=consult.completed_at,
                version_number=1,
                is_finalized=True,
            )
            db.add(rec)
            await db.flush()
            await ensure_initial_record_version(db, rec)

    if consult.follow_up_date is not None and consult.follow_up_instructions:
        existing_fu = (
            await db.execute(
                select(FollowUpRecord.id).where(
                    FollowUpRecord.consultation_id == consult.id
                )
            )
        ).first()
        if existing_fu is None:
            db.add(
                FollowUpRecord(
                    follow_up_reference=generate_clinical_reference("FUP"),
                    patient_user_id=consult.patient_user_id,
                    doctor_user_id=doctor.id,
                    consultation_id=consult.id,
                    camp_id=consult.camp_id,
                    category=(
                        payload.follow_up_category.strip()
                        if payload.follow_up_category and payload.follow_up_category.strip()
                        else "Clinical Follow-Up"
                    ),
                    follow_up_date=consult.follow_up_date,
                    instructions=consult.follow_up_instructions,
                    status=FollowUpStatus.PENDING,
                    reminder_sent_at=datetime.now(UTC),
                )
            )

    await notify_user(
        db,
        user_id=consult.patient_user_id,
        category=NotificationCategory.SYSTEM,
        title="Consultation Completed",
        body=(
            f"Dr. {doctor.full_name} finalized consultation {consult.consultation_reference} "
            f"and updated your health record."
        ),
    )
    await record_audit(
        db,
        action="DOCTOR_CONSULTATION_COMPLETED",
        resource_type="consultation",
        resource_id=str(consult.id),
        outcome="SUCCESS",
        actor_id=doctor.id,
        actor_role=doctor.role.value,
        ip_address=ip_address,
        detail=outcome.value,
    )
    await db.commit()
    return await build_structured_consultation_detail(db, doctor, consult.id, ip_address)


async def record_vitals_for_doctor(
    db: AsyncSession,
    doctor: User,
    payload: VitalSignsCreateRequest,
    ip_address: str | None,
    consultation_id: UUID | None = None,
) -> VitalSignMeasurementItem:
    """Record clinically validated vital signs without fabricating omitted fields."""
    resolved_consult_id = consultation_id or payload.consultation_id
    resolved_patient_id = payload.patient_user_id
    resolved_camp_id = payload.camp_id

    if resolved_consult_id is not None:
        consult = await _get_owned_consultation(db, doctor, resolved_consult_id, ip_address)
        if resolved_patient_id is not None and consult.patient_user_id != resolved_patient_id:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Patient does not match consultation ownership.",
            )
        resolved_patient_id = consult.patient_user_id
        resolved_camp_id = resolved_camp_id or consult.camp_id
    else:
        if resolved_patient_id is None:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="patient_user_id or consultation_id is required.",
            )
        await _ensure_doctor_authorized_for_patient(
            db, doctor, resolved_patient_id, ip_address
        )
        if resolved_camp_id is not None:
            await _ensure_doctor_assigned_to_camp(db, doctor, resolved_camp_id, ip_address)

    bmi_val = compute_bmi(payload.height_cm, payload.weight_kg)
    entry = VitalSignMeasurement(
        patient_user_id=resolved_patient_id,
        consultation_id=resolved_consult_id,
        camp_id=resolved_camp_id,
        recorded_by_user_id=doctor.id,
        systolic_bp=payload.systolic_bp,
        diastolic_bp=payload.diastolic_bp,
        heart_rate_bpm=payload.heart_rate_bpm,
        temperature_c=payload.temperature_c,
        respiratory_rate=payload.respiratory_rate,
        spo2_percent=payload.spo2_percent,
        height_cm=payload.height_cm,
        weight_kg=payload.weight_kg,
        bmi=bmi_val,
        notes=payload.notes.strip() if payload.notes and payload.notes.strip() else None,
        recorded_at=datetime.now(UTC),
    )
    db.add(entry)
    await db.flush()

    await record_audit(
        db,
        action="CLINICAL_VITALS_RECORDED",
        resource_type="vital_sign_measurement",
        resource_id=str(entry.id),
        outcome="SUCCESS",
        actor_id=doctor.id,
        actor_role=doctor.role.value,
        ip_address=ip_address,
    )
    await db.commit()
    return await _serialize_vitals(db, entry)


async def list_patient_vitals_for_doctor(
    db: AsyncSession,
    doctor: User,
    patient_user_id: UUID,
    ip_address: str | None,
    consultation_id: UUID | None = None,
) -> list[VitalSignMeasurementItem]:
    """Return recorded vital signs timeline strictly for an authorized patient."""
    await _ensure_doctor_authorized_for_patient(db, doctor, patient_user_id, ip_address)
    stmt = (
        select(VitalSignMeasurement)
        .where(VitalSignMeasurement.patient_user_id == patient_user_id)
        .order_by(desc(VitalSignMeasurement.recorded_at))
    )
    if consultation_id is not None:
        stmt = stmt.where(VitalSignMeasurement.consultation_id == consultation_id)
    rows = (await db.execute(stmt)).scalars().all()
    return [await _serialize_vitals(db, r) for r in rows]


async def list_patient_vitals_for_patient(
    db: AsyncSession, patient: User
) -> list[VitalSignMeasurementItem]:
    """Return recorded vital signs history strictly owned by the authenticated patient."""
    rows = (
        (
            await db.execute(
                select(VitalSignMeasurement)
                .where(VitalSignMeasurement.patient_user_id == patient.id)
                .order_by(desc(VitalSignMeasurement.recorded_at))
            )
        )
        .scalars()
        .all()
    )
    return [await _serialize_vitals(db, r) for r in rows]


async def list_medical_record_versions_for_doctor(
    db: AsyncSession,
    doctor: User,
    record_id: UUID,
    ip_address: str | None,
) -> list[MedicalRecordVersionItem]:
    """Return immutable revision history for a record belonging to an authorized patient."""
    record = (
        await db.execute(select(MedicalRecord).where(MedicalRecord.id == record_id))
    ).scalar_one_or_none()
    if record is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Medical record not found."
        )
    await _ensure_doctor_authorized_for_patient(
        db, doctor, record.patient_user_id, ip_address
    )
    await ensure_initial_record_version(db, record)
    await db.commit()

    versions = (
        (
            await db.execute(
                select(MedicalRecordVersion)
                .where(MedicalRecordVersion.medical_record_id == record.id)
                .order_by(desc(MedicalRecordVersion.version_number))
            )
        )
        .scalars()
        .all()
    )
    return [
        MedicalRecordVersionItem(
            id=v.id,
            medical_record_id=v.medical_record_id,
            version_number=v.version_number,
            title=v.title,
            summary=decrypt_field(v.encrypted_summary) or "",
            observations=decrypt_field(v.observations_encrypted),
            diagnosis=decrypt_field(v.diagnosis_encrypted),
            follow_up_instructions=v.follow_up_instructions,
            edited_by_user_id=v.edited_by_user_id,
            edited_by_name=await _user_display_name(db, v.edited_by_user_id),
            amendment_reason=v.amendment_reason,
            recorded_at=v.recorded_at,
            created_at=v.created_at,
        )
        for v in versions
    ]


async def list_medical_record_versions_for_patient(
    db: AsyncSession, patient: User, record_id: UUID
) -> list[MedicalRecordVersionItem]:
    """Return immutable revision history strictly for the authenticated patient's record."""
    record = (
        await db.execute(select(MedicalRecord).where(MedicalRecord.id == record_id))
    ).scalar_one_or_none()
    if record is None or record.patient_user_id != patient.id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Medical record does not belong to you.",
        )
    await ensure_initial_record_version(db, record)
    await db.commit()

    versions = (
        (
            await db.execute(
                select(MedicalRecordVersion)
                .where(MedicalRecordVersion.medical_record_id == record.id)
                .order_by(desc(MedicalRecordVersion.version_number))
            )
        )
        .scalars()
        .all()
    )
    return [
        MedicalRecordVersionItem(
            id=v.id,
            medical_record_id=v.medical_record_id,
            version_number=v.version_number,
            title=v.title,
            summary=decrypt_field(v.encrypted_summary) or "",
            observations=decrypt_field(v.observations_encrypted),
            diagnosis=decrypt_field(v.diagnosis_encrypted),
            follow_up_instructions=v.follow_up_instructions,
            edited_by_user_id=v.edited_by_user_id,
            edited_by_name=await _user_display_name(db, v.edited_by_user_id),
            amendment_reason=v.amendment_reason,
            recorded_at=v.recorded_at,
            created_at=v.created_at,
        )
        for v in versions
    ]


async def search_doctor_medical_records(
    db: AsyncSession,
    doctor: User,
    *,
    query: str = "",
    record_type: str = "",
    patient_user_id: UUID | None = None,
    camp_id: UUID | None = None,
    date_from: date | None = None,
    date_to: date | None = None,
    page: int = 1,
    page_size: int = 12,
    ip_address: str | None = None,
) -> PaginatedMedicalRecordsResponse:
    """Authorized paginated search across medical records scoped to doctor's patients."""
    if patient_user_id is not None:
        await _ensure_doctor_authorized_for_patient(
            db, doctor, patient_user_id, ip_address
        )
        allowed_ids = {patient_user_id}
    else:
        allowed_ids = await _get_authorized_patient_ids(db, doctor.id)

    if not allowed_ids:
        return PaginatedMedicalRecordsResponse(
            items=[], total=0, page=page, page_size=page_size, total_pages=1
        )

    stmt = (
        select(MedicalRecord)
        .where(MedicalRecord.patient_user_id.in_(allowed_ids))
        .order_by(desc(MedicalRecord.recorded_at), desc(MedicalRecord.created_at))
    )
    if record_type:
        stmt = stmt.where(MedicalRecord.record_type == record_type.strip())
    if camp_id is not None:
        stmt = stmt.where(MedicalRecord.camp_id == camp_id)

    raw_records = (await db.execute(stmt)).scalars().all()
    q_lower = query.strip().lower()

    serialized: list[MedicalRecordVersionedItem] = []
    for rec in raw_records:
        eff_date = (rec.recorded_at or rec.created_at).date()
        if date_from is not None and eff_date < date_from:
            continue
        if date_to is not None and eff_date > date_to:
            continue
        item = await _serialize_record_versioned(db, rec, doctor.id)
        if q_lower:
            haystack = " ".join(
                filter(
                    None,
                    [
                        item.title,
                        item.summary,
                        item.diagnosis,
                        item.observations,
                        item.patient_name,
                        item.patient_code,
                        item.record_reference,
                        item.camp_title,
                    ],
                )
            ).lower()
            if q_lower not in haystack:
                continue
        serialized.append(item)

    total = len(serialized)
    total_pages = max(1, math.ceil(total / page_size))
    start = (page - 1) * page_size
    page_items = serialized[start : start + page_size]
    return PaginatedMedicalRecordsResponse(
        items=page_items,
        total=total,
        page=page,
        page_size=page_size,
        total_pages=total_pages,
    )


async def upload_clinical_document(
    db: AsyncSession,
    doctor: User,
    *,
    patient_user_id: UUID,
    title: str,
    category: ClinicalDocumentCategory,
    filename: str | None,
    content_type: str | None,
    raw_bytes: bytes,
    consultation_id: UUID | None = None,
    medical_record_id: UUID | None = None,
    camp_id: UUID | None = None,
    notes: str | None = None,
    ip_address: str | None = None,
) -> ClinicalDocumentItem:
    """Validate, encrypt, store privately, and index a clinical medical document."""
    await _ensure_doctor_authorized_for_patient(db, doctor, patient_user_id, ip_address)
    resolved_camp_id = camp_id

    if consultation_id is not None:
        consult = await _get_owned_consultation(db, doctor, consultation_id, ip_address)
        if consult.patient_user_id != patient_user_id:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Consultation belongs to a different patient.",
            )
        resolved_camp_id = resolved_camp_id or consult.camp_id
    if medical_record_id is not None:
        rec = (
            await db.execute(
                select(MedicalRecord).where(MedicalRecord.id == medical_record_id)
            )
        ).scalar_one_or_none()
        if rec is None or rec.patient_user_id != patient_user_id:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Medical record does not belong to target patient.",
            )
        resolved_camp_id = resolved_camp_id or rec.camp_id
    if resolved_camp_id is not None:
        await _ensure_doctor_assigned_to_camp(db, doctor, resolved_camp_id, ip_address)

    clean_title = title.strip()
    if len(clean_title) < 2:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Document title must be at least 2 characters.",
        )

    safe_filename, verified_mime = _sanitize_and_validate_upload(
        filename, raw_bytes, content_type
    )
    sha256_hex = hashlib.sha256(raw_bytes).hexdigest()
    storage_key = validate_storage_key(f"{uuid4().hex}.enc")
    storage = get_clinical_storage_backend(_get_effective_settings())
    await storage.put_bytes(storage_key, encrypt_bytes(raw_bytes))

    doc = ClinicalDocument(
        document_reference=generate_clinical_reference("DOC"),
        patient_user_id=patient_user_id,
        medical_record_id=medical_record_id,
        consultation_id=consultation_id,
        camp_id=resolved_camp_id,
        uploaded_by_user_id=doctor.id,
        category=category,
        title=clean_title[:160],
        original_filename=safe_filename,
        mime_type=verified_mime,
        size_bytes=len(raw_bytes),
        sha256_checksum=sha256_hex,
        storage_key=storage_key,
        notes_encrypted=(
            encrypt_field(notes.strip()) if notes and notes.strip() else None
        ),
    )
    db.add(doc)
    await db.flush()

    db.add(
        DocumentAccessAudit(
            document_id=doc.id,
            actor_user_id=doctor.id,
            action=DocumentAccessAction.UPLOAD,
            ip_address=ip_address,
            detail=f"Uploaded {verified_mime} ({len(raw_bytes)} bytes)",
        )
    )
    await notify_user(
        db,
        user_id=patient_user_id,
        category=NotificationCategory.SYSTEM,
        title="New Medical Document Available",
        body=f"Dr. {doctor.full_name} uploaded '{doc.title}' ({doc.document_reference}).",
    )
    await record_audit(
        db,
        action="CLINICAL_DOCUMENT_UPLOADED",
        resource_type="clinical_document",
        resource_id=str(doc.id),
        outcome="SUCCESS",
        actor_id=doctor.id,
        actor_role=doctor.role.value,
        ip_address=ip_address,
    )
    await db.commit()
    return await _serialize_document(db, doc)


async def list_clinical_documents_for_doctor(
    db: AsyncSession,
    doctor: User,
    *,
    patient_user_id: UUID | None = None,
    consultation_id: UUID | None = None,
    ip_address: str | None = None,
) -> list[ClinicalDocumentItem]:
    """List encrypted medical document metadata strictly for doctor's authorized patients."""
    if patient_user_id is not None:
        await _ensure_doctor_authorized_for_patient(
            db, doctor, patient_user_id, ip_address
        )
        allowed_ids = {patient_user_id}
    else:
        allowed_ids = await _get_authorized_patient_ids(db, doctor.id)

    if not allowed_ids:
        return []
    stmt = (
        select(ClinicalDocument)
        .where(ClinicalDocument.patient_user_id.in_(allowed_ids))
        .order_by(desc(ClinicalDocument.created_at))
    )
    if consultation_id is not None:
        stmt = stmt.where(ClinicalDocument.consultation_id == consultation_id)
    rows = (await db.execute(stmt)).scalars().all()
    return [await _serialize_document(db, d) for d in rows]


async def list_clinical_documents_for_patient(
    db: AsyncSession, patient: User
) -> list[ClinicalDocumentItem]:
    """List clinical documents strictly belonging to the authenticated patient."""
    rows = (
        (
            await db.execute(
                select(ClinicalDocument)
                .where(ClinicalDocument.patient_user_id == patient.id)
                .order_by(desc(ClinicalDocument.created_at))
            )
        )
        .scalars()
        .all()
    )
    return [await _serialize_document(db, d) for d in rows]


async def download_clinical_document_for_doctor(
    db: AsyncSession,
    doctor: User,
    document_id: UUID,
    ip_address: str | None,
) -> tuple[bytes, str, str]:
    """Decrypt and return medical document bytes strictly for an authorized doctor."""
    doc = (
        await db.execute(select(ClinicalDocument).where(ClinicalDocument.id == document_id))
    ).scalar_one_or_none()
    if doc is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Clinical document not found."
        )

    allowed_ids = await _get_authorized_patient_ids(db, doctor.id)
    if doc.patient_user_id not in allowed_ids:
        db.add(
            DocumentAccessAudit(
                document_id=doc.id,
                actor_user_id=doctor.id,
                action=DocumentAccessAction.DENIED,
                ip_address=ip_address,
                detail="Doctor lacked clinical authorization for document patient.",
            )
        )
        await _deny_idor(
            db,
            doctor=doctor,
            action="DOCTOR_DOCUMENT_IDOR_BLOCKED",
            resource_type="clinical_document",
            resource_id=str(doc.id),
            ip_address=ip_address,
            detail="Doctor attempted unauthorized medical document download.",
        )

    storage = get_clinical_storage_backend(_get_effective_settings())
    encrypted_payload = await storage.get_bytes(doc.storage_key)
    if encrypted_payload is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Encrypted document payload is missing from storage.",
        )
    plaintext_bytes = decrypt_bytes(encrypted_payload)

    db.add(
        DocumentAccessAudit(
            document_id=doc.id,
            actor_user_id=doctor.id,
            action=DocumentAccessAction.DOWNLOAD,
            ip_address=ip_address,
            detail="Doctor authorized document download",
        )
    )
    await record_audit(
        db,
        action="CLINICAL_DOCUMENT_DOWNLOADED",
        resource_type="clinical_document",
        resource_id=str(doc.id),
        outcome="SUCCESS",
        actor_id=doctor.id,
        actor_role=doctor.role.value,
        ip_address=ip_address,
    )
    await db.commit()
    return plaintext_bytes, doc.mime_type, doc.original_filename


async def download_clinical_document_for_patient(
    db: AsyncSession,
    patient: User,
    document_id: UUID,
    ip_address: str | None,
) -> tuple[bytes, str, str]:
    """Decrypt and return medical document bytes strictly for the owning patient."""
    doc = (
        await db.execute(select(ClinicalDocument).where(ClinicalDocument.id == document_id))
    ).scalar_one_or_none()
    if doc is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Clinical document not found."
        )
    if doc.patient_user_id != patient.id:
        db.add(
            DocumentAccessAudit(
                document_id=doc.id,
                actor_user_id=patient.id,
                action=DocumentAccessAction.DENIED,
                ip_address=ip_address,
                detail="Patient IDOR blocked on clinical document download.",
            )
        )
        await record_audit(
            db,
            action="PATIENT_DOCUMENT_IDOR_BLOCKED",
            resource_type="clinical_document",
            resource_id=str(doc.id),
            outcome="FAILURE",
            actor_id=patient.id,
            actor_role=patient.role.value,
            ip_address=ip_address,
            detail="Patient attempted access to another patient's document.",
        )
        await db.commit()
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Medical document does not belong to you.",
        )

    storage = get_clinical_storage_backend(_get_effective_settings())
    encrypted_payload = await storage.get_bytes(doc.storage_key)
    if encrypted_payload is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Encrypted document payload is missing from storage.",
        )
    plaintext_bytes = decrypt_bytes(encrypted_payload)

    db.add(
        DocumentAccessAudit(
            document_id=doc.id,
            actor_user_id=patient.id,
            action=DocumentAccessAction.DOWNLOAD,
            ip_address=ip_address,
            detail="Patient self document download",
        )
    )
    await record_audit(
        db,
        action="PATIENT_DOCUMENT_DOWNLOADED",
        resource_type="clinical_document",
        resource_id=str(doc.id),
        outcome="SUCCESS",
        actor_id=patient.id,
        actor_role=patient.role.value,
        ip_address=ip_address,
    )
    await db.commit()
    return plaintext_bytes, doc.mime_type, doc.original_filename


async def create_follow_up(
    db: AsyncSession,
    doctor: User,
    payload: FollowUpCreateRequest,
    ip_address: str | None,
) -> FollowUpItem:
    """Create a structured clinical follow-up without auto-booking any appointment."""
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
    fu = FollowUpRecord(
        follow_up_reference=generate_clinical_reference("FUP"),
        patient_user_id=payload.patient_user_id,
        doctor_user_id=doctor.id,
        consultation_id=payload.consultation_id,
        camp_id=resolved_camp_id,
        category=payload.category.strip(),
        follow_up_date=payload.follow_up_date,
        instructions=payload.instructions.strip(),
        status=FollowUpStatus.PENDING,
        reminder_sent_at=now if payload.send_reminder else None,
    )
    db.add(fu)
    await db.flush()

    if payload.send_reminder:
        await notify_user(
            db,
            user_id=payload.patient_user_id,
            category=NotificationCategory.APPOINTMENT,
            title="Follow-Up Care Recommended",
            body=(
                f"Dr. {doctor.full_name} recommended a {fu.category} follow-up by "
                f"{fu.follow_up_date.isoformat()}: {fu.instructions[:120]}"
            ),
        )

    await record_audit(
        db,
        action="CLINICAL_FOLLOW_UP_CREATED",
        resource_type="follow_up_record",
        resource_id=str(fu.id),
        outcome="SUCCESS",
        actor_id=doctor.id,
        actor_role=doctor.role.value,
        ip_address=ip_address,
    )
    await db.commit()
    return await _serialize_follow_up(db, fu)


async def list_doctor_follow_ups(
    db: AsyncSession,
    doctor: User,
    *,
    patient_user_id: UUID | None = None,
    status_filter: FollowUpStatus | None = None,
    ip_address: str | None = None,
) -> list[FollowUpItem]:
    """List structured clinical follow-ups created by doctor or scoped to patient."""
    stmt = select(FollowUpRecord).order_by(FollowUpRecord.follow_up_date)
    if patient_user_id is not None:
        await _ensure_doctor_authorized_for_patient(
            db, doctor, patient_user_id, ip_address
        )
        stmt = stmt.where(FollowUpRecord.patient_user_id == patient_user_id)
    else:
        allowed_ids = await _get_authorized_patient_ids(db, doctor.id)
        if not allowed_ids:
            return []
        stmt = stmt.where(FollowUpRecord.patient_user_id.in_(allowed_ids))
    if status_filter is not None:
        stmt = stmt.where(FollowUpRecord.status == status_filter)
    rows = (await db.execute(stmt)).scalars().all()
    return [await _serialize_follow_up(db, r) for r in rows]


async def update_doctor_follow_up(
    db: AsyncSession,
    doctor: User,
    follow_up_id: UUID,
    payload: FollowUpUpdateRequest,
    ip_address: str | None,
) -> FollowUpItem:
    """Update clinical follow-up details or trigger a manual reminder notification."""
    fu = (
        await db.execute(select(FollowUpRecord).where(FollowUpRecord.id == follow_up_id))
    ).scalar_one_or_none()
    if fu is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail="Follow-up record not found."
        )
    await _ensure_doctor_authorized_for_patient(db, doctor, fu.patient_user_id, ip_address)

    if payload.follow_up_date is not None:
        fu.follow_up_date = payload.follow_up_date
    if payload.instructions is not None:
        fu.instructions = payload.instructions.strip()
    if payload.status is not None:
        fu.status = payload.status
    if payload.linked_appointment_id is not None:
        appt = (
            await db.execute(
                select(Appointment).where(Appointment.id == payload.linked_appointment_id)
            )
        ).scalar_one_or_none()
        if appt is None or appt.patient_user_id != fu.patient_user_id:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Linked appointment does not belong to this patient.",
            )
        fu.linked_appointment_id = appt.id
        if fu.status == FollowUpStatus.PENDING:
            fu.status = FollowUpStatus.SCHEDULED
    if payload.send_reminder:
        fu.reminder_sent_at = datetime.now(UTC)
        await notify_user(
            db,
            user_id=fu.patient_user_id,
            category=NotificationCategory.APPOINTMENT,
            title="Follow-Up Reminder",
            body=(
                f"Reminder for {fu.category} follow-up scheduled by "
                f"{fu.follow_up_date.isoformat()}: {fu.instructions[:120]}"
            ),
        )

    await record_audit(
        db,
        action="CLINICAL_FOLLOW_UP_UPDATED",
        resource_type="follow_up_record",
        resource_id=str(fu.id),
        outcome="SUCCESS",
        actor_id=doctor.id,
        actor_role=doctor.role.value,
        ip_address=ip_address,
    )
    await db.commit()
    return await _serialize_follow_up(db, fu)


async def list_patient_follow_ups(
    db: AsyncSession, patient: User
) -> list[FollowUpItem]:
    """List clinical follow-up items owned by the authenticated patient."""
    rows = (
        (
            await db.execute(
                select(FollowUpRecord)
                .where(FollowUpRecord.patient_user_id == patient.id)
                .order_by(FollowUpRecord.follow_up_date)
            )
        )
        .scalars()
        .all()
    )
    return [await _serialize_follow_up(db, r) for r in rows]


async def update_patient_follow_up(
    db: AsyncSession,
    patient: User,
    follow_up_id: UUID,
    payload: FollowUpUpdateRequest,
    ip_address: str | None,
) -> FollowUpItem:
    """Allow patient to attach their manually booked appointment or mark follow-up status."""
    fu = (
        await db.execute(select(FollowUpRecord).where(FollowUpRecord.id == follow_up_id))
    ).scalar_one_or_none()
    if fu is None or fu.patient_user_id != patient.id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Follow-up record does not belong to you.",
        )
    if payload.linked_appointment_id is not None:
        appt = (
            await db.execute(
                select(Appointment).where(Appointment.id == payload.linked_appointment_id)
            )
        ).scalar_one_or_none()
        if appt is None or appt.patient_user_id != patient.id:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Selected appointment does not belong to you.",
            )
        fu.linked_appointment_id = appt.id
        fu.status = FollowUpStatus.SCHEDULED
    if payload.status in (FollowUpStatus.COMPLETED, FollowUpStatus.CANCELLED):
        fu.status = payload.status

    await record_audit(
        db,
        action="PATIENT_FOLLOW_UP_UPDATED",
        resource_type="follow_up_record",
        resource_id=str(fu.id),
        outcome="SUCCESS",
        actor_id=patient.id,
        actor_role=patient.role.value,
        ip_address=ip_address,
    )
    await db.commit()
    return await _serialize_follow_up(db, fu)


async def _build_patient_timeline(
    db: AsyncSession,
    patient_user_id: UUID,
    *,
    viewer_doctor_id: UUID | None,
    camp_id: UUID | None = None,
    category: str = "",
    date_from: date | None = None,
    date_to: date | None = None,
) -> PatientMedicalTimelineResponse:
    """Build longitudinal clinical timeline strictly from persisted patient data."""
    p_name, p_code = await _patient_identity(db, patient_user_id)

    consult_stmt = (
        select(Consultation)
        .where(Consultation.patient_user_id == patient_user_id)
        .order_by(desc(Consultation.consulted_at))
    )
    vital_stmt = (
        select(VitalSignMeasurement)
        .where(VitalSignMeasurement.patient_user_id == patient_user_id)
        .order_by(desc(VitalSignMeasurement.recorded_at))
    )
    rec_stmt = (
        select(MedicalRecord)
        .where(MedicalRecord.patient_user_id == patient_user_id)
        .order_by(desc(MedicalRecord.recorded_at), desc(MedicalRecord.created_at))
    )
    rx_stmt = (
        select(Prescription)
        .where(
            Prescription.patient_user_id == patient_user_id,
            Prescription.status != PrescriptionStatus.DRAFT,
        )
        .order_by(desc(Prescription.issued_at))
    )
    doc_stmt = (
        select(ClinicalDocument)
        .where(ClinicalDocument.patient_user_id == patient_user_id)
        .order_by(desc(ClinicalDocument.created_at))
    )
    fu_stmt = (
        select(FollowUpRecord)
        .where(FollowUpRecord.patient_user_id == patient_user_id)
        .order_by(FollowUpRecord.follow_up_date)
    )

    if camp_id is not None:
        consult_stmt = consult_stmt.where(Consultation.camp_id == camp_id)
        vital_stmt = vital_stmt.where(VitalSignMeasurement.camp_id == camp_id)
        rec_stmt = rec_stmt.where(MedicalRecord.camp_id == camp_id)
        rx_stmt = rx_stmt.where(Prescription.camp_id == camp_id)
        doc_stmt = doc_stmt.where(ClinicalDocument.camp_id == camp_id)
        fu_stmt = fu_stmt.where(FollowUpRecord.camp_id == camp_id)

    consults = (await db.execute(consult_stmt)).scalars().all()
    vitals = (await db.execute(vital_stmt)).scalars().all()
    records = (await db.execute(rec_stmt)).scalars().all()
    rxs = (await db.execute(rx_stmt)).scalars().all()
    docs = (await db.execute(doc_stmt)).scalars().all()
    follow_ups = (await db.execute(fu_stmt)).scalars().all()

    vitals_items = [await _serialize_vitals(db, v) for v in vitals]
    record_items = [await _serialize_record_versioned(db, r, viewer_doctor_id) for r in records]
    doc_items = [await _serialize_document(db, d) for d in docs]
    fu_items = [await _serialize_follow_up(db, f) for f in follow_ups]

    events: list[TimelineEventItem] = []

    def _in_date_range(dt: datetime) -> bool:
        d = dt.date()
        if date_from is not None and d < date_from:
            return False
        if date_to is not None and d > date_to:
            return False
        return True

    for c in consults:
        if not _in_date_range(c.consulted_at):
            continue
        events.append(
            TimelineEventItem(
                id=f"con-{c.id}",
                event_type="CONSULTATION",
                occurred_at=c.consulted_at,
                title=c.chief_complaint or "Clinical Consultation",
                subtitle=f"Ref: {c.consultation_reference or str(c.id)[:8].upper()}",
                summary=decrypt_field(c.diagnosis_encrypted)
                or decrypt_field(c.observations_encrypted),
                camp_title=await _camp_title(db, c.camp_id),
                doctor_name=await _user_display_name(db, c.doctor_user_id),
                reference_code=c.consultation_reference,
                status=c.status.value,
                record_id=c.id,
            )
        )

    for v in vitals_items:
        if not _in_date_range(v.recorded_at):
            continue
        parts = [
            f"BP {v.systolic_bp}/{v.diastolic_bp} mmHg"
            if v.systolic_bp is not None and v.diastolic_bp is not None
            else None,
            f"HR {v.heart_rate_bpm} bpm" if v.heart_rate_bpm is not None else None,
            f"Temp {v.temperature_c} C" if v.temperature_c is not None else None,
            f"SpO2 {v.spo2_percent}%" if v.spo2_percent is not None else None,
            f"BMI {v.bmi}" if v.bmi is not None else None,
        ]
        events.append(
            TimelineEventItem(
                id=f"vit-{v.id}",
                event_type="VITAL_SIGNS",
                occurred_at=v.recorded_at,
                title="Recorded Vital Signs",
                subtitle=", ".join(p for p in parts if p) or "Recorded measurements",
                summary=v.notes,
                camp_title=v.camp_title,
                doctor_name=v.recorded_by_name,
                reference_code=None,
                status="RECORDED",
                metadata={
                    "systolic_bp": v.systolic_bp,
                    "diastolic_bp": v.diastolic_bp,
                    "heart_rate_bpm": v.heart_rate_bpm,
                    "spo2_percent": v.spo2_percent,
                },
            )
        )

    for r in record_items:
        if not _in_date_range(r.recorded_at):
            continue
        events.append(
            TimelineEventItem(
                id=f"rec-{r.id}",
                event_type="MEDICAL_RECORD",
                occurred_at=r.recorded_at,
                title=r.title,
                subtitle=f"{r.record_type} (v{r.version_number})",
                summary=r.summary,
                camp_title=r.camp_title,
                doctor_name=r.doctor_name,
                reference_code=r.record_reference,
                status=f"v{r.version_number}",
                record_id=r.id,
            )
        )

    for rx in rxs:
        if not _in_date_range(rx.issued_at):
            continue
        events.append(
            TimelineEventItem(
                id=f"rx-{rx.id}",
                event_type="PRESCRIPTION",
                occurred_at=rx.issued_at,
                title=f"Prescription {rx.prescription_code}",
                subtitle="Digital medication order",
                summary=rx.general_instructions,
                camp_title=await _camp_title(db, rx.camp_id),
                doctor_name=await _user_display_name(db, rx.doctor_user_id),
                reference_code=rx.prescription_code,
                status="ISSUED",
                record_id=rx.id,
            )
        )

    for d in doc_items:
        if not _in_date_range(d.created_at):
            continue
        events.append(
            TimelineEventItem(
                id=f"doc-{d.id}",
                event_type="DOCUMENT",
                occurred_at=d.created_at,
                title=d.title,
                subtitle=f"{d.category.value} - {d.original_filename}",
                summary=d.notes,
                camp_title=d.camp_title,
                doctor_name=d.uploaded_by_name,
                reference_code=d.document_reference,
                status=d.mime_type,
                record_id=d.id,
            )
        )

    for f in fu_items:
        if not _in_date_range(f.created_at):
            continue
        events.append(
            TimelineEventItem(
                id=f"fup-{f.id}",
                event_type="FOLLOW_UP",
                occurred_at=f.created_at,
                title=f"Follow-Up: {f.category}",
                subtitle=f"Target date: {f.follow_up_date.isoformat()}",
                summary=f.instructions,
                camp_title=f.camp_title,
                doctor_name=f.doctor_name,
                reference_code=f.follow_up_reference,
                status=f.status.value,
                record_id=f.id,
            )
        )

    if category:
        cat_upper = category.strip().upper()
        events = [e for e in events if e.event_type == cat_upper]

    events.sort(key=lambda item: item.occurred_at, reverse=True)

    return PatientMedicalTimelineResponse(
        patient_user_id=patient_user_id,
        patient_code=p_code,
        patient_name=p_name,
        consultations_count=len(consults),
        vitals_count=len(vitals_items),
        records_count=len(record_items),
        prescriptions_count=len(rxs),
        documents_count=len(doc_items),
        follow_ups_count=len(fu_items),
        events=events,
        vitals_series=vitals_items,
        medical_records=record_items,
        documents=doc_items,
        follow_ups=fu_items,
    )


async def get_patient_medical_timeline_for_doctor(
    db: AsyncSession,
    doctor: User,
    patient_user_id: UUID,
    *,
    camp_id: UUID | None = None,
    category: str = "",
    date_from: date | None = None,
    date_to: date | None = None,
    ip_address: str | None = None,
) -> PatientMedicalTimelineResponse:
    """Authorized doctor retrieval of longitudinal patient health timeline."""
    await _ensure_doctor_authorized_for_patient(db, doctor, patient_user_id, ip_address)
    return await _build_patient_timeline(
        db,
        patient_user_id,
        viewer_doctor_id=doctor.id,
        camp_id=camp_id,
        category=category,
        date_from=date_from,
        date_to=date_to,
    )


async def get_patient_medical_timeline_for_patient(
    db: AsyncSession,
    patient: User,
    *,
    camp_id: UUID | None = None,
    category: str = "",
    date_from: date | None = None,
    date_to: date | None = None,
) -> PatientMedicalTimelineResponse:
    """Patient self-service retrieval of longitudinal medical timeline."""
    return await _build_patient_timeline(
        db,
        patient.id,
        viewer_doctor_id=None,
        camp_id=camp_id,
        category=category,
        date_from=date_from,
        date_to=date_to,
    )
