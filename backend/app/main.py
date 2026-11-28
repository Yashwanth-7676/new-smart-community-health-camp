"""FastAPI application entrypoint for SCHCMS."""

import asyncio
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import select

from app.api.routes.router import api_router
from app.core.config import get_settings
from app.db.session import AsyncSessionLocal, dispose_engine
from app.middleware.request_id import RequestContextMiddleware
from app.models.user import AccountStatus, User, UserRole
from app.services.communication_service import run_reminder_sweep


async def _reminder_background_loop(interval_seconds: int) -> None:
    """Server-side periodic reminder runner backed cleanly by DB job ledger."""
    while True:
        try:
            async with AsyncSessionLocal() as db:
                system_admin = (
                    await db.execute(
                        select(User)
                        .where(
                            User.role == UserRole.ADMIN,
                            User.account_status == AccountStatus.ACTIVE,
                        )
                        .limit(1)
                    )
                ).scalar_one_or_none()
                if system_admin is not None:
                    await run_reminder_sweep(db, system_admin)
        except asyncio.CancelledError:
            raise
        except Exception:
            pass
        await asyncio.sleep(interval_seconds)


@asynccontextmanager
async def lifespan(_: FastAPI):
    """Manage startup, optional reminder background loop, and graceful shutdown."""
    settings = get_settings()
    task: asyncio.Task[None] | None = None
    if settings.enable_reminder_worker and settings.app_env != "test":
        task = asyncio.create_task(
            _reminder_background_loop(max(15, settings.reminder_poll_interval_seconds))
        )
    try:
        yield
    finally:
        if task is not None:
            task.cancel()
        await dispose_engine()


def create_app() -> FastAPI:
    """Construct and configure the FastAPI application instance."""
    settings = get_settings()

    app = FastAPI(
        title=settings.app_name,
        version=settings.app_version,
        openapi_url=f"{settings.api_prefix}/openapi.json",
        docs_url=f"{settings.api_prefix}/docs",
        redoc_url=f"{settings.api_prefix}/redoc",
        lifespan=lifespan,
    )

    app.add_middleware(RequestContextMiddleware)
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins,
        allow_credentials=True,
        allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
        allow_headers=["Authorization", "Content-Type", "X-Request-ID", "Idempotency-Key"],
    )

    app.include_router(api_router, prefix=settings.api_prefix)

    @app.get("/healthz", include_in_schema=False)
    async def healthz() -> dict[str, str]:
        """Lightweight container liveness probe."""
        return {"status": "ok"}

    return app


app = create_app()
