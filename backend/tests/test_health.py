"""Tests for Step 02 API and database health foundation."""

from httpx import AsyncClient
from sqlalchemy.ext.asyncio import AsyncEngine, create_async_engine

from app.api.routes.health import get_db_engine
from app.core.config import get_settings
from app.main import app


async def test_api_health_endpoint(client: AsyncClient) -> None:
    """GET /api/health returns 200 OK with service metadata and security headers."""
    response = await client.get("/api/health")

    assert response.status_code == 200
    payload = response.json()
    assert payload["status"] == "ok"
    assert payload["service"] == "schcms-backend"
    assert payload["version"] == "0.3.0"
    assert "timestamp" in payload
    assert response.headers["X-Content-Type-Options"] == "nosniff"
    assert response.headers["X-Frame-Options"] == "DENY"
    assert "X-Request-ID" in response.headers


async def test_database_health_connected(
    client: AsyncClient,
    test_engine: AsyncEngine,
) -> None:
    """GET /api/health/database returns 200 OK when database responds to SELECT 1."""
    response = await client.get("/api/health/database")

    assert response.status_code == 200
    payload = response.json()
    assert payload["status"] == "ok"
    assert payload["connected"] is True
    assert payload["dialect"] == test_engine.dialect.name
    assert isinstance(payload["latency_ms"], float)


async def test_database_health_unreachable_returns_503() -> None:
    """GET /api/health/database returns 503 without leaking credentials when unreachable."""
    broken_engine = create_async_engine(
        "postgresql+asyncpg://secret_user:secret_pass@127.0.0.1:59999/nonexistent"
    )
    app.dependency_overrides[get_db_engine] = lambda: broken_engine
    try:
        from httpx import ASGITransport

        transport = ASGITransport(app=app)
        async with AsyncClient(transport=transport, base_url="http://test") as client:
            response = await client.get("/api/health/database")

        assert response.status_code == 503
        payload = response.json()
        assert payload["status"] == "unhealthy"
        assert payload["connected"] is False
        assert "secret_pass" not in payload["target"]
        assert "secret_pass" not in payload["detail"]
    finally:
        app.dependency_overrides.clear()
        await broken_engine.dispose()


def test_sanitized_database_target_masks_credentials() -> None:
    """Settings.sanitized_database_target never exposes username or password."""
    settings = get_settings()
    target = settings.sanitized_database_target
    assert "schcms_dev_password_change_me" not in target
    assert "@" not in target
