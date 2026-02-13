from __future__ import annotations

from datetime import UTC, datetime, timedelta

import aiosqlite
from httpx import AsyncClient

from app.auth import create_license_token
from app.constants import ALL_FEATURES, FREE_FEATURES


async def test_validate_active_trial_returns_premium(client: AsyncClient) -> None:
    trial_response = await client.post(
        "/api/v1/trial/activate",
        json={"extension_id": "ext-license", "fingerprint": "fp-license"},
        headers={"x-forwarded-for": "2.2.2.2"},
    )
    token = trial_response.json()["license_token"]

    response = await client.get(
        "/api/v1/license/validate",
        headers={"Authorization": f"Bearer {token}"},
    )

    data = response.json()
    assert response.status_code == 200
    assert data["valid"] is True
    assert data["tier"] == "premium"
    assert data["trial"] is True
    assert data["features_enabled"] == ALL_FEATURES


async def test_validate_expired_trial_returns_free(client: AsyncClient) -> None:
    token = create_license_token(
        user_id=999,
        tier="premium",
        features=ALL_FEATURES,
        trial=True,
        expires_at=(datetime.now(UTC) - timedelta(days=1)).isoformat(),
    )

    response = await client.get(
        "/api/v1/license/validate",
        headers={"Authorization": f"Bearer {token}"},
    )

    assert response.status_code == 200
    assert response.json() == {
        "valid": True,
        "tier": "free",
        "trial": False,
        "features_enabled": FREE_FEATURES,
    }


async def test_validate_active_subscription_returns_premium(
    client: AsyncClient, db_path: str
) -> None:
    async with aiosqlite.connect(db_path) as db:
        await db.execute(
            """
            INSERT INTO users(extension_id, email, stripe_customer_id, created_at)
            VALUES (?, ?, ?, ?)
            """,
            ("ext-sub", "sub@example.com", "cus_123", datetime.now(UTC).isoformat()),
        )
        cursor = await db.execute(
            "SELECT id FROM users WHERE extension_id = ?",
            ("ext-sub",),
        )
        user_row = await cursor.fetchone()
        assert user_row is not None
        await db.execute(
            """
            INSERT INTO subscriptions(
                user_id, stripe_subscription_id, plan, status,
                trial_start, trial_end, current_period_end
            ) VALUES (?, ?, ?, ?, ?, ?, ?)
            """,
            (
                user_row[0],
                "sub_123",
                "monthly",
                "active",
                None,
                None,
                (datetime.now(UTC) + timedelta(days=30)).isoformat(),
            ),
        )
        await db.commit()

    token = create_license_token(
        user_id=int(user_row[0]),
        tier="free",
        features=FREE_FEATURES,
        trial=False,
        expires_at=(datetime.now(UTC) + timedelta(days=1)).isoformat(),
    )

    response = await client.get(
        "/api/v1/license/validate",
        headers={"Authorization": f"Bearer {token}"},
    )

    data = response.json()
    assert response.status_code == 200
    assert data["valid"] is True
    assert data["tier"] == "premium"
    assert data["trial"] is False
    assert data["features_enabled"] == ALL_FEATURES


async def test_validate_invalid_token_returns_401(client: AsyncClient) -> None:
    response = await client.get(
        "/api/v1/license/validate",
        headers={"Authorization": "Bearer invalid-token"},
    )

    assert response.status_code == 401
