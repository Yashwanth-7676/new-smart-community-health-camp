"""Database session management, asyncpg SSL normalization, and async engine lifecycle."""

import ssl
from collections.abc import AsyncIterator
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit

from sqlalchemy.ext.asyncio import (
    AsyncEngine,
    AsyncSession,
    async_sessionmaker,
    create_async_engine,
)

from app.core.config import Settings, get_settings


def normalize_asyncpg_url_and_connect_args(
    database_url: str,
) -> tuple[str, dict[str, object]]:
    """Normalize PostgreSQL URLs (e.g. Neon/Supabase `?sslmode=require`) for asyncpg."""
    cleaned_url = database_url.strip()
    if cleaned_url.startswith("postgres://"):
        cleaned_url = "postgresql+asyncpg://" + cleaned_url[len("postgres://") :]
    elif cleaned_url.startswith("postgresql://"):
        cleaned_url = "postgresql+asyncpg://" + cleaned_url[len("postgresql://") :]

    if not cleaned_url.startswith("postgresql+asyncpg://"):
        return cleaned_url, {}

    parsed = urlsplit(cleaned_url)
    params = dict(parse_qsl(parsed.query, keep_blank_values=True))
    sslmode = params.pop("sslmode", "").lower()
    ssl_param = params.pop("ssl", "").lower()
    params.pop("channel_binding", None)

    connect_args: dict[str, object] = {}
    if sslmode in ("require", "verify-ca", "verify-full") or ssl_param in ("true", "1", "require"):
        connect_args["ssl"] = ssl.create_default_context()

    normalized_query = urlencode(params)
    normalized_url = urlunsplit(
        (parsed.scheme, parsed.netloc, parsed.path, normalized_query, parsed.fragment)
    )
    return normalized_url, connect_args


def build_async_engine(settings: Settings) -> AsyncEngine:
    """Create an async SQLAlchemy engine tuned for the configured dialect."""
    normalized_url, connect_args = normalize_asyncpg_url_and_connect_args(settings.database_url)
    engine_kwargs: dict[str, object] = {
        "echo": settings.db_echo,
        "pool_pre_ping": True,
    }
    if connect_args:
        engine_kwargs["connect_args"] = connect_args
    if not settings.is_sqlite:
        engine_kwargs["pool_size"] = settings.db_pool_size
        engine_kwargs["max_overflow"] = settings.db_max_overflow

    return create_async_engine(normalized_url, **engine_kwargs)


_settings = get_settings()
engine: AsyncEngine = build_async_engine(_settings)
AsyncSessionLocal = async_sessionmaker(
    bind=engine,
    class_=AsyncSession,
    expire_on_commit=False,
    autoflush=False,
)


async def get_db() -> AsyncIterator[AsyncSession]:
    """Yield a scoped async database session per request."""
    async with AsyncSessionLocal() as session:
        yield session


async def dispose_engine() -> None:
    """Dispose database connection pool on shutdown."""
    await engine.dispose()
