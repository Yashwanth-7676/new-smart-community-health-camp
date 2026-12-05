"""Administrator-only governance, user management, verification, and audit routes."""

import math
from datetime import UTC, datetime
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from sqlalchemy import func, or_, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.auth.dependencies import require_active_user, require_roles
from app.core.security import hash_password
from app.db.session import get_db
from app.models.auth import AuthAuditLog, RefreshSession
from app.models.operations import (
    Appointment,
    CampDoctorAssignment,
    CampStatus,
    CampVolunteerAssignment,
    HealthCamp,
    Notification,
    NotificationCategory,
)
from app.models.user import (
    AccountStatus,
    ApprovalStatus,
    DoctorProfile,
    OrganizerProfile,
    PatientProfile,
    User,
    UserRole,
    VolunteerProfile,
)
from app.schemas.admin import (
    AdminDoctorItem,
    AdminOrganizerItem,
    AdminOverviewResponse,
    AdminPasswordResetResponse,
    AdminPatientItem,
    AdminUserSummary,
    AdminVolunteerItem,
    ApprovalDecisionRequest,
    AuditLogItem,
    GlobalSearchHit,
    GlobalSearchResponse,
    PaginatedResponse,
    PendingDoctorItem,
    PendingOrganizerItem,
    ProvisionAdminRequest,
    UserStatusUpdateRequest,
)
from app.schemas.auth import UserResponse
from app.services.audit_service import record_audit
from app.services.auth_service import (
    admin_reset_patient_password,
    load_user_with_profiles,
    to_user_response,
)
from app.services.notification_service import notify_user

router = APIRouter(
    prefix="/admin",
    tags=["Admin"],
    dependencies=[
        Depends(require_roles(UserRole.ADMIN)),
        Depends(require_active_user),
    ],
)


@router.get("/overview", response_model=AdminOverviewResponse)
async def admin_overview(
    admin_user: Annotated[User, Depends(require_roles(UserRole.ADMIN))],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> AdminOverviewResponse:
    """Return real aggregate KPI metrics for the Admin command center."""
    total_users = (await db.execute(select(func.count(User.id)))).scalar_one()
    active_users = (
        await db.execute(
            select(func.count(User.id)).where(User.account_status == AccountStatus.ACTIVE)
        )
    ).scalar_one()
    total_patients = (
        await db.execute(select(func.count(User.id)).where(User.role == UserRole.PATIENT))
    ).scalar_one()
    verified_doctors = (
        await db.execute(
            select(func.count(DoctorProfile.id)).where(
                DoctorProfile.verification_status == ApprovalStatus.APPROVED
            )
        )
    ).scalar_one()
    pending_doctors = (
        await db.execute(
            select(func.count(DoctorProfile.id)).where(
                DoctorProfile.verification_status == ApprovalStatus.PENDING
            )
        )
    ).scalar_one()
    pending_organizers = (
        await db.execute(
            select(func.count(OrganizerProfile.id)).where(
                OrganizerProfile.approval_status == ApprovalStatus.PENDING
            )
        )
    ).scalar_one()
    active_volunteers = (
        await db.execute(
            select(func.count(User.id)).where(
                User.role == UserRole.VOLUNTEER,
                User.account_status == AccountStatus.ACTIVE,
            )
        )
    ).scalar_one()
    total_camps = (await db.execute(select(func.count(HealthCamp.id)))).scalar_one()
    upcoming_camps = (
        await db.execute(
            select(func.count(HealthCamp.id)).where(HealthCamp.status == CampStatus.UPCOMING)
        )
    ).scalar_one()
    ongoing_camps = (
        await db.execute(
            select(func.count(HealthCamp.id)).where(HealthCamp.status == CampStatus.ONGOING)
        )
    ).scalar_one()
    total_appointments = (
        await db.execute(select(func.count(Appointment.id)))
    ).scalar_one()
    unread_notifications = (
        await db.execute(
            select(func.count(Notification.id)).where(
                Notification.user_id == admin_user.id,
                Notification.is_read.is_(False),
            )
        )
    ).scalar_one()

    return AdminOverviewResponse(
        total_users=total_users,
        active_users=active_users,
        total_patients=total_patients,
        verified_doctors=verified_doctors,
        pending_doctors=pending_doctors,
        pending_organizers=pending_organizers,
        active_volunteers=active_volunteers,
        total_camps=total_camps,
        upcoming_camps=upcoming_camps,
        ongoing_camps=ongoing_camps,
        total_appointments=total_appointments,
        unread_notifications=unread_notifications,
    )


@router.get("/search", response_model=GlobalSearchResponse)
async def admin_global_search(
    db: Annotated[AsyncSession, Depends(get_db)],
    q: str = Query(min_length=1, max_length=80),
) -> GlobalSearchResponse:
    """Search across health camps and non-sensitive user summaries."""
    pattern = f"%{q.strip()}%"
    hits: list[GlobalSearchHit] = []

    camps = (
        await db.execute(
            select(HealthCamp)
            .where(or_(HealthCamp.title.ilike(pattern), HealthCamp.description.ilike(pattern)))
            .limit(5)
        )
    ).scalars().all()
    for c in camps:
        hits.append(
            GlobalSearchHit(
                kind="CAMP",
                id=str(c.id),
                title=c.title,
                subtitle=f"Status: {c.status.value}",
                href="/dashboard/admin/camps",
            )
        )

    users = (
        await db.execute(
            select(User)
            .where(or_(User.full_name.ilike(pattern), User.email.ilike(pattern)))
            .limit(8)
        )
    ).scalars().all()
    role_href = {
        UserRole.PATIENT: "/dashboard/admin/patients",
        UserRole.DOCTOR: "/dashboard/admin/doctors",
        UserRole.ORGANIZER: "/dashboard/admin/organizers",
        UserRole.VOLUNTEER: "/dashboard/admin/volunteers",
        UserRole.ADMIN: "/dashboard/admin/settings",
    }
    for u in users:
        hits.append(
            GlobalSearchHit(
                kind=u.role.value,
                id=str(u.id),
                title=u.full_name,
                subtitle=f"{u.role.value} · {u.account_status.value}",
                href=role_href[u.role],
            )
        )

    return GlobalSearchResponse(query=q, hits=hits)


@router.get("/users", response_model=list[AdminUserSummary])
async def list_users(
    db: Annotated[AsyncSession, Depends(get_db)],
) -> list[AdminUserSummary]:
    """List platform users (non-sensitive summary columns only)."""
    rows = (
        await db.execute(select(User).order_by(User.created_at.desc()).limit(100))
    ).scalars().all()
    return [
        AdminUserSummary(
            id=u.id,
            email=u.email,
            full_name=u.full_name,
            role=u.role,
            account_status=u.account_status,
            is_email_verified=u.is_email_verified,
            created_at=u.created_at,
        )
        for u in rows
    ]


@router.get("/patients", response_model=PaginatedResponse[AdminPatientItem])
async def list_patients(
    db: Annotated[AsyncSession, Depends(get_db)],
    search: str = Query(default="", max_length=100),
    status_filter: AccountStatus | None = None,
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=10, ge=1, le=50),
) -> PaginatedResponse[AdminPatientItem]:
    """Server-paginated administrative patient list (strictly excludes medical records)."""
    base = (
        select(User, PatientProfile)
        .join(PatientProfile, PatientProfile.user_id == User.id)
        .where(User.role == UserRole.PATIENT)
    )
    if search.strip():
        p = f"%{search.strip()}%"
        base = base.where(
            or_(
                User.full_name.ilike(p),
                User.email.ilike(p),
                PatientProfile.patient_code.ilike(p),
                PatientProfile.city.ilike(p),
            )
        )
    if status_filter is not None:
        base = base.where(User.account_status == status_filter)

    total = (
        await db.execute(select(func.count()).select_from(base.subquery()))
    ).scalar_one()
    rows = (
        await db.execute(
            base.order_by(User.created_at.desc())
            .offset((page - 1) * page_size)
            .limit(page_size)
        )
    ).all()

    items: list[AdminPatientItem] = []
    for user, profile in rows:
        appt_count = (
            await db.execute(
                select(func.count(Appointment.id)).where(
                    Appointment.patient_user_id == user.id
                )
            )
        ).scalar_one()
        items.append(
            AdminPatientItem(
                user_id=user.id,
                full_name=user.full_name,
                email=user.email,
                patient_code=profile.patient_code,
                city=profile.city,
                account_status=user.account_status,
                is_email_verified=user.is_email_verified,
                appointment_count=appt_count,
                created_at=user.created_at,
            )
        )

    total_pages = max(1, math.ceil(total / page_size))
    return PaginatedResponse(
        items=items, total=total, page=page, page_size=page_size, total_pages=total_pages
    )


@router.get("/doctors", response_model=PaginatedResponse[AdminDoctorItem])
async def list_doctors(
    db: Annotated[AsyncSession, Depends(get_db)],
    search: str = Query(default="", max_length=100),
    verification_status: ApprovalStatus | None = None,
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=10, ge=1, le=50),
) -> PaginatedResponse[AdminDoctorItem]:
    """Server-paginated doctor directory with license & specialty details."""
    base = (
        select(User, DoctorProfile)
        .join(DoctorProfile, DoctorProfile.user_id == User.id)
        .where(User.role == UserRole.DOCTOR)
    )
    if search.strip():
        p = f"%{search.strip()}%"
        base = base.where(
            or_(
                User.full_name.ilike(p),
                User.email.ilike(p),
                DoctorProfile.license_number.ilike(p),
                DoctorProfile.specialization.ilike(p),
            )
        )
    if verification_status is not None:
        base = base.where(DoctorProfile.verification_status == verification_status)

    total = (
        await db.execute(select(func.count()).select_from(base.subquery()))
    ).scalar_one()
    rows = (
        await db.execute(
            base.order_by(User.created_at.desc())
            .offset((page - 1) * page_size)
            .limit(page_size)
        )
    ).all()

    doc_ids = [u.id for u, _ in rows]
    camp_count_map: dict[UUID, int] = {}
    if doc_ids:
        counts = (
            await db.execute(
                select(
                    CampDoctorAssignment.doctor_user_id,
                    func.count(CampDoctorAssignment.id),
                )
                .where(CampDoctorAssignment.doctor_user_id.in_(doc_ids))
                .group_by(CampDoctorAssignment.doctor_user_id)
            )
        ).all()
        camp_count_map = {uid: int(cnt) for uid, cnt in counts}

    items: list[AdminDoctorItem] = [
        AdminDoctorItem(
            user_id=user.id,
            full_name=user.full_name,
            email=user.email,
            license_number=profile.license_number,
            qualifications=profile.qualifications,
            specialization=profile.specialization,
            document_reference=profile.document_reference,
            verification_status=profile.verification_status,
            account_status=user.account_status,
            assigned_camp_count=camp_count_map.get(user.id, 0),
            created_at=user.created_at,
        )
        for user, profile in rows
    ]

    total_pages = max(1, math.ceil(total / page_size))
    return PaginatedResponse(
        items=items, total=total, page=page, page_size=page_size, total_pages=total_pages
    )


@router.get("/organizers", response_model=PaginatedResponse[AdminOrganizerItem])
async def list_organizers(
    db: Annotated[AsyncSession, Depends(get_db)],
    search: str = Query(default="", max_length=100),
    approval_status: ApprovalStatus | None = None,
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=10, ge=1, le=50),
) -> PaginatedResponse[AdminOrganizerItem]:
    """Server-paginated organizer directory."""
    base = (
        select(User, OrganizerProfile)
        .join(OrganizerProfile, OrganizerProfile.user_id == User.id)
        .where(User.role == UserRole.ORGANIZER)
    )
    if search.strip():
        p = f"%{search.strip()}%"
        base = base.where(
            or_(
                User.full_name.ilike(p),
                User.email.ilike(p),
                OrganizerProfile.organization_name.ilike(p),
            )
        )
    if approval_status is not None:
        base = base.where(OrganizerProfile.approval_status == approval_status)

    total = (
        await db.execute(select(func.count()).select_from(base.subquery()))
    ).scalar_one()
    rows = (
        await db.execute(
            base.order_by(User.created_at.desc())
            .offset((page - 1) * page_size)
            .limit(page_size)
        )
    ).all()

    org_ids = [u.id for u, _ in rows]
    camp_count_map: dict[UUID, int] = {}
    if org_ids:
        counts = (
            await db.execute(
                select(HealthCamp.organizer_id, func.count(HealthCamp.id))
                .where(HealthCamp.organizer_id.in_(org_ids))
                .group_by(HealthCamp.organizer_id)
            )
        ).all()
        camp_count_map = {uid: int(cnt) for uid, cnt in counts if uid is not None}

    items: list[AdminOrganizerItem] = [
        AdminOrganizerItem(
            user_id=user.id,
            full_name=user.full_name,
            email=user.email,
            organization_name=profile.organization_name,
            organization_type=profile.organization_type,
            registration_reference=profile.registration_reference,
            approval_status=profile.approval_status,
            account_status=user.account_status,
            camp_count=camp_count_map.get(user.id, 0),
            created_at=user.created_at,
        )
        for user, profile in rows
    ]

    total_pages = max(1, math.ceil(total / page_size))
    return PaginatedResponse(
        items=items, total=total, page=page, page_size=page_size, total_pages=total_pages
    )


@router.get("/volunteers", response_model=PaginatedResponse[AdminVolunteerItem])
async def list_volunteers(
    db: Annotated[AsyncSession, Depends(get_db)],
    search: str = Query(default="", max_length=100),
    status_filter: AccountStatus | None = None,
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=10, ge=1, le=50),
) -> PaginatedResponse[AdminVolunteerItem]:
    """Server-paginated volunteer directory."""
    base = (
        select(User, VolunteerProfile)
        .join(VolunteerProfile, VolunteerProfile.user_id == User.id)
        .where(User.role == UserRole.VOLUNTEER)
    )
    if search.strip():
        p = f"%{search.strip()}%"
        base = base.where(
            or_(
                User.full_name.ilike(p),
                User.email.ilike(p),
                VolunteerProfile.availability.ilike(p),
            )
        )
    if status_filter is not None:
        base = base.where(User.account_status == status_filter)

    total = (
        await db.execute(select(func.count()).select_from(base.subquery()))
    ).scalar_one()
    rows = (
        await db.execute(
            base.order_by(User.created_at.desc())
            .offset((page - 1) * page_size)
            .limit(page_size)
        )
    ).all()

    vol_ids = [u.id for u, _ in rows]
    camp_count_map: dict[UUID, int] = {}
    if vol_ids:
        counts = (
            await db.execute(
                select(
                    CampVolunteerAssignment.volunteer_user_id,
                    func.count(CampVolunteerAssignment.id),
                )
                .where(CampVolunteerAssignment.volunteer_user_id.in_(vol_ids))
                .group_by(CampVolunteerAssignment.volunteer_user_id)
            )
        ).all()
        camp_count_map = {uid: int(cnt) for uid, cnt in counts}

    items: list[AdminVolunteerItem] = [
        AdminVolunteerItem(
            user_id=user.id,
            full_name=user.full_name,
            email=user.email,
            availability=profile.availability,
            experience_summary=profile.experience_summary,
            account_status=user.account_status,
            assigned_camp_count=camp_count_map.get(user.id, 0),
            created_at=user.created_at,
        )
        for user, profile in rows
    ]

    total_pages = max(1, math.ceil(total / page_size))
    return PaginatedResponse(
        items=items, total=total, page=page, page_size=page_size, total_pages=total_pages
    )


@router.patch("/users/{user_id}/status", response_model=AdminUserSummary)
async def update_user_status(
    user_id: UUID,
    payload: UserStatusUpdateRequest,
    request: Request,
    admin_user: Annotated[User, Depends(require_roles(UserRole.ADMIN))],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> AdminUserSummary:
    """Activate or suspend a user account."""
    target = (await db.execute(select(User).where(User.id == user_id))).scalar_one_or_none()
    if target is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found.")

    if target.id == admin_user.id and payload.account_status == AccountStatus.SUSPENDED:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Administrators cannot suspend their own account.",
        )

    target.account_status = payload.account_status
    if payload.account_status in (AccountStatus.SUSPENDED, AccountStatus.REJECTED):
        target.token_version += 1
        await db.execute(
            update(RefreshSession)
            .where(
                RefreshSession.user_id == target.id,
                RefreshSession.revoked_at.is_(None),
            )
            .values(revoked_at=datetime.now(UTC))
        )
    await record_audit(
        db,
        action="ADMIN_USER_STATUS_UPDATED",
        resource_type="user",
        resource_id=str(target.id),
        outcome="SUCCESS",
        actor_id=admin_user.id,
        actor_role=admin_user.role.value,
        ip_address=request.client.host if request.client else None,
        detail=f"Set status={payload.account_status.value}",
    )
    await db.commit()
    return AdminUserSummary(
        id=target.id,
        email=target.email,
        full_name=target.full_name,
        role=target.role,
        account_status=target.account_status,
        is_email_verified=target.is_email_verified,
        created_at=target.created_at,
    )


@router.post("/users/{user_id}/reset-password", response_model=AdminPasswordResetResponse)
async def reset_patient_password_by_admin(
    user_id: UUID,
    request: Request,
    admin_user: Annotated[User, Depends(require_roles(UserRole.ADMIN))],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> AdminPasswordResetResponse:
    """Issue a one-time random temporary password for a patient account."""
    target, temporary_password = await admin_reset_patient_password(
        db,
        target_user_id=user_id,
        admin_user=admin_user,
        ip_address=request.client.host if request.client else None,
    )
    return AdminPasswordResetResponse(
        user_id=target.id,
        email=target.email,
        full_name=target.full_name,
        temporary_password=temporary_password,
        must_change_password=target.must_change_password,
        message=(
            "Temporary password generated. Share it securely with the patient; "
            "it will not be shown again."
        ),
    )


@router.get("/doctors/pending", response_model=list[PendingDoctorItem])
async def list_pending_doctors(
    db: Annotated[AsyncSession, Depends(get_db)],
) -> list[PendingDoctorItem]:
    """List doctor accounts awaiting license verification."""
    stmt = (
        select(DoctorProfile, User)
        .join(User, DoctorProfile.user_id == User.id)
        .where(DoctorProfile.verification_status == ApprovalStatus.PENDING)
        .order_by(DoctorProfile.created_at.asc())
    )
    rows = (await db.execute(stmt)).all()
    return [
        PendingDoctorItem(
            user_id=user.id,
            full_name=user.full_name,
            email=user.email,
            license_number=profile.license_number,
            qualifications=profile.qualifications,
            specialization=profile.specialization,
            document_reference=profile.document_reference,
            verification_status=profile.verification_status,
            created_at=profile.created_at,
        )
        for profile, user in rows
    ]


@router.patch("/doctors/{doctor_user_id}/verify", response_model=UserResponse)
async def verify_doctor(
    doctor_user_id: UUID,
    payload: ApprovalDecisionRequest,
    request: Request,
    admin_user: Annotated[User, Depends(require_roles(UserRole.ADMIN))],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> UserResponse:
    """Approve or reject a doctor's professional credentials."""
    if payload.decision == ApprovalStatus.PENDING:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Decision must be APPROVED or REJECTED.",
        )

    doctor = await load_user_with_profiles(db, doctor_user_id)
    if doctor is None or doctor.role != UserRole.DOCTOR or doctor.doctor_profile is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Doctor profile not found.",
        )

    now = datetime.now(UTC)
    doctor.doctor_profile.verification_status = payload.decision
    doctor.doctor_profile.verified_by = admin_user.id
    doctor.doctor_profile.verified_at = now
    doctor.doctor_profile.review_notes = payload.notes

    if payload.decision == ApprovalStatus.APPROVED:
        doctor.account_status = (
            AccountStatus.ACTIVE
            if doctor.is_email_verified
            else AccountStatus.PENDING_VERIFICATION
        )
    else:
        doctor.account_status = AccountStatus.REJECTED

    await notify_user(
        db,
        user_id=doctor.id,
        category=NotificationCategory.APPROVAL,
        title=f"Doctor Verification {payload.decision.value.title()}",
        body=payload.notes or f"Credential review updated to {payload.decision.value}.",
    )
    await record_audit(
        db,
        action="DOCTOR_CREDENTIAL_DECISION",
        resource_type="doctor_profile",
        resource_id=str(doctor.id),
        outcome="SUCCESS",
        actor_id=admin_user.id,
        actor_role=admin_user.role.value,
        ip_address=request.client.host if request.client else None,
        detail=f"decision={payload.decision.value}",
    )
    await db.commit()
    return to_user_response(doctor)


@router.get("/organizers/pending", response_model=list[PendingOrganizerItem])
async def list_pending_organizers(
    db: Annotated[AsyncSession, Depends(get_db)],
) -> list[PendingOrganizerItem]:
    """List organizer accounts awaiting approval."""
    stmt = (
        select(OrganizerProfile, User)
        .join(User, OrganizerProfile.user_id == User.id)
        .where(OrganizerProfile.approval_status == ApprovalStatus.PENDING)
        .order_by(OrganizerProfile.created_at.asc())
    )
    rows = (await db.execute(stmt)).all()
    return [
        PendingOrganizerItem(
            user_id=user.id,
            full_name=user.full_name,
            email=user.email,
            organization_name=profile.organization_name,
            organization_type=profile.organization_type,
            registration_reference=profile.registration_reference,
            approval_status=profile.approval_status,
            created_at=profile.created_at,
        )
        for profile, user in rows
    ]


@router.patch("/organizers/{organizer_user_id}/approve", response_model=UserResponse)
async def approve_organizer(
    organizer_user_id: UUID,
    payload: ApprovalDecisionRequest,
    request: Request,
    admin_user: Annotated[User, Depends(require_roles(UserRole.ADMIN))],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> UserResponse:
    """Approve or reject an organizer account."""
    if payload.decision == ApprovalStatus.PENDING:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Decision must be APPROVED or REJECTED.",
        )

    organizer = await load_user_with_profiles(db, organizer_user_id)
    if (
        organizer is None
        or organizer.role != UserRole.ORGANIZER
        or organizer.organizer_profile is None
    ):
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Organizer profile not found.",
        )

    now = datetime.now(UTC)
    organizer.organizer_profile.approval_status = payload.decision
    organizer.organizer_profile.approved_by = admin_user.id
    organizer.organizer_profile.approved_at = now
    organizer.organizer_profile.review_notes = payload.notes

    if payload.decision == ApprovalStatus.APPROVED:
        organizer.account_status = (
            AccountStatus.ACTIVE
            if organizer.is_email_verified
            else AccountStatus.PENDING_VERIFICATION
        )
    else:
        organizer.account_status = AccountStatus.REJECTED

    await notify_user(
        db,
        user_id=organizer.id,
        category=NotificationCategory.APPROVAL,
        title=f"Organizer Application {payload.decision.value.title()}",
        body=payload.notes or f"Application status updated to {payload.decision.value}.",
    )
    await record_audit(
        db,
        action="ORGANIZER_APPROVAL_DECISION",
        resource_type="organizer_profile",
        resource_id=str(organizer.id),
        outcome="SUCCESS",
        actor_id=admin_user.id,
        actor_role=admin_user.role.value,
        ip_address=request.client.host if request.client else None,
        detail=f"decision={payload.decision.value}",
    )
    await db.commit()
    return to_user_response(organizer)


@router.post(
    "/admins",
    response_model=AdminUserSummary,
    status_code=status.HTTP_201_CREATED,
)
async def provision_admin(
    payload: ProvisionAdminRequest,
    request: Request,
    admin_user: Annotated[User, Depends(require_roles(UserRole.ADMIN))],
    db: Annotated[AsyncSession, Depends(get_db)],
) -> AdminUserSummary:
    """Provision an additional administrator (authorized Admin only)."""
    normalized_email = payload.email.strip().lower()
    dup = (
        await db.execute(select(User).where(User.email == normalized_email))
    ).scalar_one_or_none()
    if dup is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="User with this email already exists.",
        )

    new_admin = User(
        email=normalized_email,
        password_hash=hash_password(payload.password),
        full_name=payload.full_name.strip(),
        role=UserRole.ADMIN,
        account_status=AccountStatus.ACTIVE,
        is_email_verified=True,
        privacy_consent_at=datetime.now(UTC),
    )
    db.add(new_admin)
    await db.flush()

    await record_audit(
        db,
        action="ADMIN_PROVISIONED",
        resource_type="user",
        resource_id=str(new_admin.id),
        outcome="SUCCESS",
        actor_id=admin_user.id,
        actor_role=admin_user.role.value,
        ip_address=request.client.host if request.client else None,
    )
    await db.commit()

    return AdminUserSummary(
        id=new_admin.id,
        email=new_admin.email,
        full_name=new_admin.full_name,
        role=new_admin.role,
        account_status=new_admin.account_status,
        is_email_verified=new_admin.is_email_verified,
        created_at=new_admin.created_at,
    )


@router.get("/audit-logs", response_model=PaginatedResponse[AuditLogItem])
async def list_audit_logs(
    db: Annotated[AsyncSession, Depends(get_db)],
    search: str = Query(default="", max_length=100),
    outcome: str = Query(default="", max_length=24),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=15, ge=1, le=100),
) -> PaginatedResponse[AuditLogItem]:
    """Return server-paginated authentication & RBAC security audit events."""
    base = select(AuthAuditLog)
    if search.strip():
        p = f"%{search.strip()}%"
        base = base.where(
            or_(
                AuthAuditLog.action.ilike(p),
                AuthAuditLog.resource_type.ilike(p),
                AuthAuditLog.detail.ilike(p),
            )
        )
    if outcome.strip():
        base = base.where(AuthAuditLog.outcome == outcome.strip().upper())

    total = (
        await db.execute(select(func.count()).select_from(base.subquery()))
    ).scalar_one()
    logs = (
        await db.execute(
            base.order_by(AuthAuditLog.created_at.desc())
            .offset((page - 1) * page_size)
            .limit(page_size)
        )
    ).scalars().all()

    total_pages = max(1, math.ceil(total / page_size))
    return PaginatedResponse(
        items=[
            AuditLogItem(
                id=log.id,
                actor_id=log.actor_id,
                actor_role=log.actor_role,
                action=log.action,
                resource_type=log.resource_type,
                resource_id=log.resource_id,
                outcome=log.outcome,
                ip_address=log.ip_address,
                detail=log.detail,
                created_at=log.created_at,
            )
            for log in logs
        ],
        total=total,
        page=page,
        page_size=page_size,
        total_pages=total_pages,
    )
