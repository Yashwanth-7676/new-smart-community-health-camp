"""System and database health endpoints."""

from typing import Annotated

from fastapi import APIRouter, Depends, Response, status
from sqlalchemy.ext.asyncio import AsyncEngine

from app.core.config import Settings, get_settings
from app.db.session import engine
from app.schemas.health import DatabaseHealthResponse, HealthResponse
from app.services.health_service import check_database_health, get_api_health

router = APIRouter(prefix="/health", tags=["Health"])


def get_db_engine() -> AsyncEngine:
    """Provide active SQLAlchemy async engine for health probing."""
    return engine


@router.get("", response_model=HealthResponse)
async def api_health(
    settings: Annotated[Settings, Depends(get_settings)],
) -> HealthResponse:
    """Verify the FastAPI application process is alive and configured."""
    return get_api_health(settings)


@router.get(
    "/database",
    response_model=DatabaseHealthResponse,
    responses={
        status.HTTP_503_SERVICE_UNAVAILABLE: {
            "model": DatabaseHealthResponse,
            "description": "Database is configured but currently unreachable.",
        }
    },
)
async def database_health(
    response: Response,
    settings: Annotated[Settings, Depends(get_settings)],
    db_engine: Annotated[AsyncEngine, Depends(get_db_engine)],
) -> DatabaseHealthResponse:
    """Verify PostgreSQL (or configured database) connectivity via SELECT 1."""
    result = await check_database_health(db_engine, settings)
    if not result.connected:
        response.status_code = status.HTTP_503_SERVICE_UNAVAILABLE
    return result
