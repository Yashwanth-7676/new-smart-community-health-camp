"""Tests for Phase 7B simplified 5-field health camp creation."""

from datetime import UTC, datetime, timedelta

from httpx import AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession

from app.core.security import hash_password
from app.models.operations import CampLocation
from app.models.user import AccountStatus, ApprovalStatus, OrganizerProfile, User, UserRole

STRONG_PASS = "PulseCamp#2026"


async def _seed_user(db: AsyncSession, email: str, role: UserRole) -> User:
    user = User(
        email=email,
        password_hash=hash_password(STRONG_PASS),
        full_name=f"{role.value.title()} Tester",
        role=role,
        account_status=AccountStatus.ACTIVE,
        is_email_verified=True,
        privacy_consent_at=datetime.now(UTC),
    )
    db.add(user)
    await db.flush()
    if role == UserRole.ORGANIZER:
        db.add(
            OrganizerProfile(
                user_id=user.id,
                organization_name="Community Health Org",
                approval_status=ApprovalStatus.APPROVED,
                approved_at=datetime.now(UTC),
            )
        )
    await db.commit()
    return user


async def _login(client: AsyncClient, email: str) -> str:
    resp = await client.post(
        "/api/auth/login",
        json={"email": email, "password": STRONG_PASS, "remember_me": False},
    )
    assert resp.status_code == 200, resp.text
    return resp.json()["access_token"]


async def _seed_location(db: AsyncSession) -> CampLocation:
    loc = CampLocation(
        name="Community Civic Center",
        address_line="100 Main St",
        city="Austin",
        max_stations=6,
    )
    db.add(loc)
    await db.commit()
    return loc


async def test_admin_can_create_camp_with_five_required_fields_only(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    await _seed_user(db_session, "admin.simple@schcms-demo.org", UserRole.ADMIN)
    loc = await _seed_location(db_session)
    token = await _login(client, "admin.simple@schcms-demo.org")
    headers = {"Authorization": f"Bearer {token}"}

    start = (datetime.now(UTC) + timedelta(days=5)).isoformat()
    end = (datetime.now(UTC) + timedelta(days=5, hours=6)).isoformat()

    resp = await client.post(
        "/api/admin/camps",
        headers=headers,
        json={
            "title": "Minimal Admin Camp",
            "location_id": str(loc.id),
            "start_datetime": start,
            "end_datetime": end,
            "max_capacity": 120,
        },
    )
    assert resp.status_code == 201, resp.text
    data = resp.json()
    assert data["title"] == "Minimal Admin Camp"
    assert data["max_capacity"] == 120

    # Invalid date range rejected
    bad_dates = await client.post(
        "/api/admin/camps",
        headers=headers,
        json={
            "title": "Bad Dates Camp",
            "location_id": str(loc.id),
            "start_datetime": end,
            "end_datetime": start,
            "max_capacity": 50,
        },
    )
    assert bad_dates.status_code == 422

    # Invalid capacity rejected
    bad_cap = await client.post(
        "/api/admin/camps",
        headers=headers,
        json={
            "title": "Bad Capacity Camp",
            "location_id": str(loc.id),
            "start_datetime": start,
            "end_datetime": end,
            "max_capacity": 0,
        },
    )
    assert bad_cap.status_code == 422


async def test_organizer_and_operations_accept_optional_description_and_specialties(
    client: AsyncClient, db_session: AsyncSession
) -> None:
    await _seed_user(db_session, "org.simple@schcms-demo.org", UserRole.ORGANIZER)
    loc = await _seed_location(db_session)
    token = await _login(client, "org.simple@schcms-demo.org")
    headers = {"Authorization": f"Bearer {token}"}

    start = (datetime.now(UTC) + timedelta(days=7)).isoformat()
    end = (datetime.now(UTC) + timedelta(days=7, hours=5)).isoformat()

    org_resp = await client.post(
        "/api/organizer/camps",
        headers=headers,
        json={
            "title": "Minimal Organizer Camp",
            "location_id": str(loc.id),
            "start_datetime": start,
            "end_datetime": end,
            "max_capacity": 80,
        },
    )
    assert org_resp.status_code == 201, org_resp.text
    assert org_resp.json()["description"] == ""
    assert org_resp.json()["specialties"] == []

    ops_resp = await client.post(
        "/api/camps",
        headers=headers,
        json={
            "title": "Minimal Operations Camp",
            "location_id": str(loc.id),
            "start_datetime": start,
            "end_datetime": end,
            "max_capacity": 90,
        },
    )
    assert ops_resp.status_code == 201, ops_resp.text
    assert ops_resp.json()["title"] == "Minimal Operations Camp"
