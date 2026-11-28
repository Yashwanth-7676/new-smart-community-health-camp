"""RBAC-enforced encrypted medical record endpoints preventing IDOR cross-user access."""

from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth.dependencies import get_current_user, require_verified_doctor
from app.core.security import decrypt_field, encrypt_field
from app.db.session import get_db
from app.models.medical_record import MedicalRecord
from app.models.user import AccountStatus, User, UserRole
from app.schemas.records import MedicalRecordCreateRequest, MedicalRecordResponse
from app.services.audit_service import record_audit

router = APIRouter(prefix="/records", tags=["Medical Records"])


@router.post(
    "",
    response_model=MedicalRecordResponse,
    status_code=status.HTTP_201_CREATED,
)
async def create_medical_record(
    payload: MedicalRecordCreateRequest,
    request: Request,
    doctor: Annotated[User, Depends(require_verified_doctor)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> MedicalRecordResponse:
    """Allow an authorized verified Doctor to create an encrypted record."""
    patient = (
        await db.execute(select(User).where(User.id == payload.patient_user_id))
    ).scalar_one_or_none()
    if patient is None or patient.role != UserRole.PATIENT:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Patient account not found.",
        )

    encrypted = encrypt_field(payload.summary)
    assert encrypted is not None

    record = MedicalRecord(
        patient_user_id=patient.id,
        assigned_doctor_id=doctor.id,
        record_type=payload.record_type.strip(),
        title=payload.title.strip(),
        encrypted_summary=encrypted,
    )
    db.add(record)
    await db.flush()

    await record_audit(
        db,
        action="MEDICAL_RECORD_CREATED",
        resource_type="medical_record",
        resource_id=str(record.id),
        outcome="SUCCESS",
        actor_id=doctor.id,
        actor_role=doctor.role.value,
        ip_address=request.client.host if request.client else None,
    )
    await db.commit()

    return MedicalRecordResponse(
        id=record.id,
        patient_user_id=record.patient_user_id,
        assigned_doctor_id=record.assigned_doctor_id,
        record_type=record.record_type,
        title=record.title,
        summary=payload.summary,
        created_at=record.created_at,
    )


@router.get("/patients/{patient_user_id}", response_model=list[MedicalRecordResponse])
async def list_patient_medical_records(
    patient_user_id: UUID,
    request: Request,
    current_user: Annotated[User, Depends(get_current_user)],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> list[MedicalRecordResponse]:
    """
    Retrieve encrypted medical records with strict object-level RBAC:
    - PATIENT: own records only (cross-patient IDOR rejected with 403).
    - DOCTOR: must be verified & active, and sees only records assigned to them.
    - ORGANIZER / VOLUNTEER / ADMIN: denied clinical payload access with 403.
    """
    ip = request.client.host if request.client else None

    if current_user.role == UserRole.PATIENT:
        if (
            current_user.account_status != AccountStatus.ACTIVE
            or current_user.id != patient_user_id
        ):
            await record_audit(
                db,
                action="MEDICAL_RECORD_IDOR_BLOCKED",
                resource_type="patient_records",
                resource_id=str(patient_user_id),
                outcome="DENIED",
                actor_id=current_user.id,
                actor_role=current_user.role.value,
                ip_address=ip,
                detail="Patient attempted unauthorized record access",
            )
            await db.commit()
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Access to another patient's medical records is prohibited.",
            )
        stmt = select(MedicalRecord).where(
            MedicalRecord.patient_user_id == patient_user_id
        )
    elif current_user.role == UserRole.DOCTOR:
        if (
            current_user.account_status != AccountStatus.ACTIVE
            or current_user.doctor_profile is None
        ):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Doctor credentials must be verified before accessing records.",
            )
        stmt = select(MedicalRecord).where(
            MedicalRecord.patient_user_id == patient_user_id,
            MedicalRecord.assigned_doctor_id == current_user.id,
        )
    else:
        await record_audit(
            db,
            action="MEDICAL_RECORD_ROLE_BLOCKED",
            resource_type="patient_records",
            resource_id=str(patient_user_id),
            outcome="DENIED",
            actor_id=current_user.id,
            actor_role=current_user.role.value,
            ip_address=ip,
            detail="Role not permitted to access clinical medical records",
        )
        await db.commit()
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Your role does not have permission to read private medical records.",
        )

    rows = (
        await db.execute(stmt.order_by(MedicalRecord.created_at.desc()))
    ).scalars().all()

    if current_user.role == UserRole.DOCTOR and not rows:
        # Check if patient has records assigned to other doctors -> deny cross-patient snooping
        other_exists = (
            await db.execute(
                select(MedicalRecord.id).where(
                    MedicalRecord.patient_user_id == patient_user_id
                )
            )
        ).first()
        if other_exists is not None:
            await record_audit(
                db,
                action="UNASSIGNED_DOCTOR_RECORD_BLOCKED",
                resource_type="patient_records",
                resource_id=str(patient_user_id),
                outcome="DENIED",
                actor_id=current_user.id,
                actor_role=current_user.role.value,
                ip_address=ip,
            )
            await db.commit()
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="You are not assigned to this patient's records.",
            )

    await record_audit(
        db,
        action="MEDICAL_RECORD_ACCESSED",
        resource_type="patient_records",
        resource_id=str(patient_user_id),
        outcome="SUCCESS",
        actor_id=current_user.id,
        actor_role=current_user.role.value,
        ip_address=ip,
    )
    await db.commit()

    return [
        MedicalRecordResponse(
            id=r.id,
            patient_user_id=r.patient_user_id,
            assigned_doctor_id=r.assigned_doctor_id,
            record_type=r.record_type,
            title=r.title,
            summary=decrypt_field(r.encrypted_summary) or "",
            created_at=r.created_at,
        )
        for r in rows
    ]
