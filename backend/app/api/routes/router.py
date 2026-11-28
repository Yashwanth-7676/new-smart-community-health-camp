"""Top-level API router aggregating all route groups."""

from fastapi import APIRouter

from app.api.routes.admin import router as admin_router
from app.api.routes.admin_operations import router as admin_operations_router
from app.api.routes.ai_assistant import router as ai_assistant_router
from app.api.routes.analytics import router as analytics_router
from app.api.routes.appointments import router as appointments_router
from app.api.routes.auth import router as auth_router
from app.api.routes.camp_checkin import router as camp_checkin_router
from app.api.routes.camp_operations import router as camp_operations_router
from app.api.routes.doctor import router as doctor_router
from app.api.routes.health import router as health_router
from app.api.routes.notifications import router as notifications_router
from app.api.routes.organizer import router as organizer_router
from app.api.routes.patient import router as patient_router
from app.api.routes.records import router as records_router
from app.api.routes.volunteer import router as volunteer_router
from app.api.routes.workspaces import router as workspaces_router

api_router = APIRouter()
api_router.include_router(health_router)
api_router.include_router(auth_router)
api_router.include_router(admin_router)
api_router.include_router(admin_operations_router)
api_router.include_router(doctor_router)
api_router.include_router(organizer_router)
api_router.include_router(patient_router)
api_router.include_router(volunteer_router)
api_router.include_router(camp_operations_router)
api_router.include_router(camp_checkin_router)
api_router.include_router(appointments_router)
api_router.include_router(workspaces_router)
api_router.include_router(records_router)
api_router.include_router(notifications_router)
api_router.include_router(ai_assistant_router)
api_router.include_router(analytics_router)
