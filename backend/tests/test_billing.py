from __future__ import annotations

from datetime import UTC, datetime, timedelta
from unittest.mock import patch

import aiosqlite
from httpx import AsyncClient

from app.auth import create_license_token
from app.constants import FREE_FEATURES


async def test_billing_portal_success(client: AsyncClient, db_path: str) -> None:
    async with aiosqlite.connect(db_path) as db:
        await db.execute(
            """
            INSERT INTO users(extension_id, email, stripe_customer_id, created_at)
            VALUES (?, ?, ?, ?)
            """,
            (
                "ext-billing",
                "billing@example.com",
                "cus_portal",
                datetime.now(UTC).isoformat(),
            ),
        )
        cursor = await db.execute(
            "SELECT id FROM users WHERE extension_id = ?", ("ext-billing",)
        )
        row = await cursor.fetchone()
        assert row is not None
        user_id = row[0]
        await db.commit()

    token = create_license_token(
        user_id=user_id,
        tier="free",
        features=FREE_FEATURES,
        trial=False,
        expires_at=(datetime.now(UTC) + timedelta(days=1)).isoformat(),
    )

    with patch(
        "app.routes.billing.stripe.billing_portal.Session.create"
    ) as create_portal:
        create_portal.return_value = {"url": "https://stripe.test/portal"}
        response = await client.get(
            "/api/v1/billing-portal",
            headers={"Authorization": f"Bearer {token}"},
        )

    assert response.status_code == 200
    assert response.json() == {"portal_url": "https://stripe.test/portal"}
    kwargs = create_portal.call_args.kwargs
    assert kwargs["customer"] == "cus_portal"


async def test_billing_portal_requires_customer_id(
    client: AsyncClient, db_path: str
) -> None:
    async with aiosqlite.connect(db_path) as db:
        await db.execute(
            """
            INSERT INTO users(extension_id, email, stripe_customer_id, created_at)
            VALUES (?, ?, ?, ?)
            """,
            (
                "ext-billing-no-customer",
                "billing@example.com",
                None,
                datetime.now(UTC).isoformat(),
            ),
        )
        cursor = await db.execute(
            "SELECT id FROM users WHERE extension_id = ?",
            ("ext-billing-no-customer",),
        )
        row = await cursor.fetchone()
        assert row is not None
        user_id = row[0]
        await db.commit()

    token = create_license_token(
        user_id=user_id,
        tier="free",
        features=FREE_FEATURES,
        trial=False,
        expires_at=(datetime.now(UTC) + timedelta(days=1)).isoformat(),
    )

    response = await client.get(
        "/api/v1/billing-portal",
        headers={"Authorization": f"Bearer {token}"},
    )

    assert response.status_code == 400
