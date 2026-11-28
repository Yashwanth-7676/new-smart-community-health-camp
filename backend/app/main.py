"""FastAPI application entrypoint for SCHCMS."""

import asyncio
import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from sqlalchemy import select

from app.api.routes.router import api_router
from app.core.config import get_settings
from app.db.session import AsyncSessionLocal, dispose_engine
from app.middleware.request_id import RequestContextMiddleware
from app.models.user import AccountStatus, User, UserRole
from app.services.communication_service import run_reminder_sweep
from app.services.report_export_service import run_scheduled_reports_sweep


async def _reminder_background_loop(interval_seconds: int) -> None:
    """Server-side periodic reminder & scheduled report runner backed cleanly by DB ledgers."""
    settings = get_settings()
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
                    if settings.enable_reminder_worker:
                        await run_reminder_sweep(db, system_admin)
                    if settings.enable_scheduled_reports_worker:
                        await run_scheduled_reports_sweep(db, system_admin)
        except asyncio.CancelledError:
            raise
        except Exception:
            pass
        await asyncio.sleep(interval_seconds)


@asynccontextmanager
async def lifespan(_: FastAPI):
    """Manage startup, optional reminder/report background loop, and graceful shutdown."""
    settings = get_settings()
    task: asyncio.Task[None] | None = None
    if (
        settings.enable_reminder_worker or settings.enable_scheduled_reports_worker
    ) and settings.app_env != "test":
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
    is_prod = settings.app_env == "production"

    app = FastAPI(
        title=settings.app_name,
        version=settings.app_version,
        openapi_url=None if is_prod else f"{settings.api_prefix}/openapi.json",
        docs_url=None if is_prod else f"{settings.api_prefix}/docs",
        redoc_url=None if is_prod else f"{settings.api_prefix}/redoc",
        lifespan=lifespan,
    )

    app.add_middleware(RequestContextMiddleware)
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins,
        allow_credentials=True,
        allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
        allow_headers=[
            "Authorization",
            "Content-Type",
            "X-Request-ID",
            "Idempotency-Key",
            "X-CSRF-Token",
        ],
    )

    @app.exception_handler(Exception)
    async def unhandled_exception_handler(
        request: Request, exc: Exception
    ) -> JSONResponse:
        logging.getLogger("schcms.error").error(
            "Unhandled error on %s %s: %s",
            request.method,
            request.url.path,
            type(exc).__name__,
        )
        return JSONResponse(
            status_code=500,
            content={"detail": "An unexpected internal error occurred."},
        )

    app.include_router(api_router, prefix=settings.api_prefix)

    @app.get("/healthz", include_in_schema=False)
    async def healthz() -> dict[str, str]:
        """Lightweight container liveness probe."""
        return {"status": "ok"}

    return app


app = create_app()
