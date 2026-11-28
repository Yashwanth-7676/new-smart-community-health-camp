"""Health and database connectivity check services."""

from datetime import UTC, datetime
from time import perf_counter

from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.ext.asyncio import AsyncEngine

from app.core.config import Settings
from app.schemas.health import DatabaseHealthResponse, HealthResponse


def get_api_health(settings: Settings) -> HealthResponse:
    """Build liveness health response for the API service."""
    return HealthResponse(
        status="ok",
        service="schcms-backend",
        version=settings.app_version,
        environment=settings.app_env,
        timestamp=datetime.now(UTC),
    )


async def check_database_health(
    db_engine: AsyncEngine,
    settings: Settings,
) -> DatabaseHealthResponse:
    """Execute a lightweight SELECT 1 probe against the configured database."""
    start = perf_counter()
    dialect = db_engine.dialect.name
    try:
        async with db_engine.connect() as conn:
            await conn.execute(text("SELECT 1"))
        latency_ms = round((perf_counter() - start) * 1000, 2)
        return DatabaseHealthResponse(
            status="ok",
            connected=True,
            dialect=dialect,
            target=settings.sanitized_database_target,
            latency_ms=latency_ms,
            detail="Database connection verified.",
            timestamp=datetime.now(UTC),
        )
    except (SQLAlchemyError, OSError, TimeoutError) as exc:
        return DatabaseHealthResponse(
            status="unhealthy",
            connected=False,
            dialect=dialect,
            target=settings.sanitized_database_target,
            latency_ms=None,
            detail=f"Database unreachable ({type(exc).__name__}). Check service & config.",
            timestamp=datetime.now(UTC),
        )
