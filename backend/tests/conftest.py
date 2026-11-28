"""Shared pytest fixtures for backend verification."""

from collections.abc import AsyncIterator
from pathlib import Path

import pytest
from httpx import ASGITransport, AsyncClient
from sqlalchemy.ext.asyncio import (
    AsyncEngine,
    AsyncSession,
    async_sessionmaker,
    create_async_engine,
)

from app.api.routes.health import get_db_engine
from app.core.config import Settings, get_settings
from app.core.rate_limit import auth_rate_limiter
from app.db.base import Base
from app.db.session import get_db
from app.main import app
from app.services.email_service import EmailService, get_email_service


@pytest.fixture
async def test_engine() -> AsyncIterator[AsyncEngine]:
    """Provide an isolated in-memory SQLite async engine with full schema."""
    engine = create_async_engine("sqlite+aiosqlite:///:memory:")
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    try:
        yield engine
    finally:
        await engine.dispose()


@pytest.fixture
def test_mailer() -> EmailService:
    """Isolated EmailService instance in test mode."""
    return EmailService(Settings(app_env="test"))


@pytest.fixture
async def db_session(test_engine: AsyncEngine) -> AsyncIterator[AsyncSession]:
    """Provide direct AsyncSession for seeding test records/admins."""
    session_factory = async_sessionmaker(
        bind=test_engine,
        class_=AsyncSession,
        expire_on_commit=False,
    )
    async with session_factory() as session:
        yield session


@pytest.fixture
async def client(
    test_engine: AsyncEngine,
    test_mailer: EmailService,
    tmp_path: Path,
) -> AsyncIterator[AsyncClient]:
    """Provide an HTTPX AsyncClient wired to the FastAPI app and isolated DB."""
    auth_rate_limiter.clear()
    session_factory = async_sessionmaker(
        bind=test_engine,
        class_=AsyncSession,
        expire_on_commit=False,
        autoflush=False,
    )

    async def override_get_db() -> AsyncIterator[AsyncSession]:
        async with session_factory() as session:
            yield session

    def override_get_settings() -> Settings:
        return Settings(
            app_env="test",
            login_rate_limit_attempts=20,
            clinical_storage_dir=str(tmp_path / "clinical_documents"),
        )

    app.dependency_overrides[get_db_engine] = lambda: test_engine
    app.dependency_overrides[get_db] = override_get_db
    app.dependency_overrides[get_email_service] = lambda: test_mailer
    app.dependency_overrides[get_settings] = override_get_settings

    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as async_client:
        yield async_client

    app.dependency_overrides.clear()
    auth_rate_limiter.clear()
