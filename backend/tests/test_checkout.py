from __future__ import annotations

from datetime import UTC, datetime, timedelta
from unittest.mock import patch

import aiosqlite
from httpx import AsyncClient

from app.auth import create_license_token
from app.constants import FREE_FEATURES


async def test_create_checkout_session(client: AsyncClient, db_path: str) -> None:
    async with aiosqlite.connect(db_path) as db:
        await db.execute(
            """
            INSERT INTO users(extension_id, email, stripe_customer_id, created_at)
            VALUES (?, ?, ?, ?)
            """,
            (
                "ext-checkout",
                "checkout@example.com",
                None,
                datetime.now(UTC).isoformat(),
            ),
        )
        cursor = await db.execute(
            "SELECT id FROM users WHERE extension_id = ?",
            ("ext-checkout",),
        )
        user_row = await cursor.fetchone()
        assert user_row is not None
        user_id = user_row[0]
        await db.commit()

    token = create_license_token(
        user_id=user_id,
        tier="free",
        features=FREE_FEATURES,
        trial=False,
        expires_at=(datetime.now(UTC) + timedelta(days=2)).isoformat(),
    )

    with patch("app.routes.checkout.stripe.checkout.Session.create") as create_session:
        create_session.return_value = {"url": "https://stripe.test/checkout"}
        response = await client.post(
            "/api/v1/checkout/create",
            headers={"Authorization": f"Bearer {token}"},
            json={
                "extension_id": "ext-checkout",
                "plan": "monthly",
                "email": "checkout@example.com",
            },
        )

    assert response.status_code == 200
    assert response.json() == {"checkout_url": "https://stripe.test/checkout"}
    kwargs = create_session.call_args.kwargs
    assert kwargs["metadata"]["extension_id"] == "ext-checkout"
    assert kwargs["metadata"]["user_id"] == str(user_id)


async def test_create_checkout_requires_valid_token(client: AsyncClient) -> None:
    response = await client.post(
        "/api/v1/checkout/create",
        json={"extension_id": "ext-checkout", "plan": "annual", "email": "x@y.z"},
    )

    assert response.status_code == 401
