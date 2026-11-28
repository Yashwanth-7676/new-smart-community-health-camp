"""Role-scoped workspace verification endpoints enforcing least-privilege RBAC."""

from typing import Annotated

from fastapi import APIRouter, Depends

from app.auth.dependencies import (
    require_active_user,
    require_approved_organizer,
    require_roles,
    require_verified_doctor,
)
from app.models.user import User, UserRole

router = APIRouter(prefix="/workspaces", tags=["Role Workspaces"])


@router.get("/doctor")
async def doctor_workspace(
    doctor: Annotated[User, Depends(require_verified_doctor)],
) -> dict[str, str]:
    """Protected workspace accessible only to Admin-verified active Doctors."""
    return {
        "role": doctor.role.value,
        "status": "authorized",
        "license_number": doctor.doctor_profile.license_number if doctor.doctor_profile else "",
    }


@router.get("/organizer")
async def organizer_workspace(
    organizer: Annotated[User, Depends(require_approved_organizer)],
) -> dict[str, str]:
    """Protected workspace accessible only to Admin-approved active Organizers."""
    return {
        "role": organizer.role.value,
        "status": "authorized",
        "organization_name": (
            organizer.organizer_profile.organization_name
            if organizer.organizer_profile
            else ""
        ),
    }


@router.get("/volunteer")
async def volunteer_workspace(
    volunteer: Annotated[User, Depends(require_roles(UserRole.VOLUNTEER))],
    _: Annotated[User, Depends(require_active_user)],
) -> dict[str, str]:
    """Protected workspace accessible only to active Volunteers."""
    return {
        "role": volunteer.role.value,
        "status": "authorized",
        "availability": (
            volunteer.volunteer_profile.availability if volunteer.volunteer_profile else ""
        ),
    }


@router.get("/patient")
async def patient_workspace(
    patient: Annotated[User, Depends(require_roles(UserRole.PATIENT))],
    _: Annotated[User, Depends(require_active_user)],
) -> dict[str, str]:
    """Protected workspace accessible only to active Patients."""
    return {
        "role": patient.role.value,
        "status": "authorized",
        "patient_code": (
            patient.patient_profile.patient_code if patient.patient_profile else ""
        ),
    }
