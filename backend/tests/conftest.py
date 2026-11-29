"""Shared pytest fixtures supporting SQLite or PostgreSQL via Alembic migrations.

Note: Prior to Stage OPS-2a, `test_engine` unconditionally created an in-memory
SQLite database using `Base.metadata.create_all` and did not execute Alembic
migrations. It now runs `alembic upgrade head` against SQLite (default) or
PostgreSQL when `SCHCMS_TEST_DATABASE_URL` is configured.
"""

import os
import shutil
from collections.abc import AsyncIterator, Iterator
from pathlib import Path
from urllib.parse import urlsplit, urlunsplit

import pytest
from alembic.config import Config
from httpx import ASGITransport, AsyncClient
from sqlalchemy import create_engine, event, text
from sqlalchemy.ext.asyncio import (
    AsyncEngine,
    AsyncSession,
    async_sessionmaker,
    create_async_engine,
)

from alembic import command
from app.api.routes.health import get_db_engine
from app.core.config import Settings, get_settings
from app.core.rate_limit import auth_rate_limiter
from app.db.base import Base
from app.db.session import get_db
from app.main import app
from app.services.email_service import EmailService, get_email_service

BACKEND_DIR = Path(__file__).resolve().parents[1]
ALEMBIC_INI = BACKEND_DIR / "alembic.ini"
ALEMBIC_DIR = BACKEND_DIR / "alembic"


def _configured_test_db_url() -> str:
    return os.environ.get("SCHCMS_TEST_DATABASE_URL", "").strip()


def is_postgres_url(url: str) -> bool:
    return url.startswith("postgresql")


def _to_sync_postgres_url(async_url: str) -> str:
    if "+asyncpg" in async_url:
        return async_url.replace("+asyncpg", "+psycopg2", 1)
    return async_url


def _run_alembic_upgrade_sync(target_async_url: str) -> None:
    """Run `alembic upgrade head` cleanly against the target database URL."""
    prev_db = os.environ.get("SCHCMS_DATABASE_URL")
    os.environ["SCHCMS_DATABASE_URL"] = target_async_url
    get_settings.cache_clear()
    try:
        cfg = Config(str(ALEMBIC_INI))
        cfg.set_main_option("script_location", str(ALEMBIC_DIR))
        command.upgrade(cfg, "head")
    finally:
        if prev_db is None:
            os.environ.pop("SCHCMS_DATABASE_URL", None)
        else:
            os.environ["SCHCMS_DATABASE_URL"] = prev_db
        get_settings.cache_clear()


def _reset_postgres_public_schema(pg_async_url: str) -> None:
    """Reset PostgreSQL public schema before running Alembic upgrade head."""
    # Prefer psycopg2 if installed; otherwise execute async drop via asyncpg.
    try:
        sync_engine = create_engine(_to_sync_postgres_url(pg_async_url))
        with sync_engine.begin() as conn:
            conn.execute(text("DROP SCHEMA IF EXISTS public CASCADE"))
            conn.execute(text("CREATE SCHEMA public"))
        sync_engine.dispose()
    except ModuleNotFoundError:
        import asyncio

        async def _reset_async() -> None:
            eng = create_async_engine(pg_async_url)
            try:
                async with eng.begin() as conn:
                    await conn.execute(text("DROP SCHEMA IF EXISTS public CASCADE"))
                    await conn.execute(text("CREATE SCHEMA public"))
            finally:
                await eng.dispose()

        asyncio.run(_reset_async())


async def _truncate_postgres_tables(engine: AsyncEngine) -> None:
    """Truncate all domain tables (preserving `alembic_version`) between tests."""
    table_names = [f'"{t.name}"' for t in Base.metadata.sorted_tables]
    if not table_names:
        return
    stmt = text(f"TRUNCATE TABLE {', '.join(table_names)} RESTART IDENTITY CASCADE")
    async with engine.begin() as conn:
        await conn.execute(stmt)


@pytest.fixture(scope="session")
def _migrated_test_target(tmp_path_factory: pytest.TempPathFactory) -> Iterator[dict[str, str]]:
    """Build the test schema once per session strictly using `alembic upgrade head`."""
    env_url = _configured_test_db_url()
    if env_url and is_postgres_url(env_url):
        _reset_postgres_public_schema(env_url)
        _run_alembic_upgrade_sync(env_url)
        yield {"dialect": "postgresql", "url": env_url}
        return

    tpl_dir = tmp_path_factory.mktemp("alembic_sqlite_template")
    tpl_db = tpl_dir / "migrated_template.db"
    tpl_url = f"sqlite+aiosqlite:///{tpl_db.as_posix()}"
    _run_alembic_upgrade_sync(tpl_url)
    yield {"dialect": "sqlite", "template_path": str(tpl_db)}


@pytest.fixture
async def test_engine(
    _migrated_test_target: dict[str, str],
    tmp_path: Path,
) -> AsyncIterator[AsyncEngine]:
    """Provide an isolated async engine whose schema was built via Alembic migrations."""
    if _migrated_test_target["dialect"] == "postgresql":
        pg_url = _migrated_test_target["url"]
        engine = create_async_engine(pg_url, pool_pre_ping=True)
        await _truncate_postgres_tables(engine)
        try:
            yield engine
        finally:
            await _truncate_postgres_tables(engine)
            await engine.dispose()
        return

    db_file = tmp_path / "test_case.db"
    shutil.copy2(_migrated_test_target["template_path"], db_file)
    engine = create_async_engine(
        f"sqlite+aiosqlite:///{db_file.as_posix()}",
        connect_args={"timeout": 30},
    )

    @event.listens_for(engine.sync_engine, "connect")
    def _set_sqlite_pragmas(dbapi_conn, _conn_record) -> None:
        cursor = dbapi_conn.cursor()
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.close()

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
    active_url = str(test_engine.url)
    # Preserve password when building Settings copy cleanly from test env URL
    configured = _configured_test_db_url()
    settings_db_url = (
        configured
        if configured and is_postgres_url(configured)
        else urlunsplit(urlsplit(active_url))
    )

    async def override_get_db() -> AsyncIterator[AsyncSession]:
        async with session_factory() as session:
            yield session

    def override_get_settings() -> Settings:
        return Settings(
            app_env="test",
            database_url=settings_db_url,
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
