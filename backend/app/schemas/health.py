"""Health check response schemas."""

from datetime import datetime
from typing import Literal

from pydantic import BaseModel


class HealthResponse(BaseModel):
    """API liveness payload returned by GET /api/health."""

    status: Literal["ok"]
    service: str
    version: str
    environment: str
    timestamp: datetime


class DatabaseHealthResponse(BaseModel):
    """Database readiness payload returned by GET /api/health/database."""

    status: Literal["ok", "unhealthy"]
    connected: bool
    dialect: str
    target: str
    latency_ms: float | None = None
    detail: str
    timestamp: datetime
