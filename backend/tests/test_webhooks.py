from __future__ import annotations

from datetime import UTC, datetime
from unittest.mock import patch

import aiosqlite
from httpx import AsyncClient


async def test_webhook_checkout_completed_is_idempotent(
    client: AsyncClient, db_path: str
) -> None:
    async with aiosqlite.connect(db_path) as db:
        await db.execute(
            """
            INSERT INTO users(extension_id, email, stripe_customer_id, created_at)
            VALUES (?, ?, ?, ?)
            """,
            ("ext-webhook", "w@example.com", None, datetime.now(UTC).isoformat()),
        )
        await db.commit()

    event = {
        "type": "checkout.session.completed",
        "data": {
            "object": {
                "subscription": "sub_cs_123",
                "customer": "cus_abc",
                "metadata": {"extension_id": "ext-webhook", "user_id": "1"},
            }
        },
    }

    with patch(
        "app.routes.webhooks.stripe.Webhook.construct_event", return_value=event
    ):
        first = await client.post(
            "/api/v1/webhooks/stripe",
            content=b"{}",
            headers={"stripe-signature": "sig"},
        )
        second = await client.post(
            "/api/v1/webhooks/stripe",
            content=b"{}",
            headers={"stripe-signature": "sig"},
        )

    assert first.status_code == 200
    assert second.status_code == 200

    async with aiosqlite.connect(db_path) as db:
        cursor = await db.execute(
            "SELECT COUNT(*) FROM subscriptions WHERE stripe_subscription_id = ?",
            ("sub_cs_123",),
        )
        row = await cursor.fetchone()
        assert row is not None
        count = row[0]
        assert count == 1


async def test_webhook_subscription_deleted_sets_cancelled(
    client: AsyncClient, db_path: str
) -> None:
    async with aiosqlite.connect(db_path) as db:
        await db.execute(
            """
            INSERT INTO users(extension_id, email, stripe_customer_id, created_at)
            VALUES (?, ?, ?, ?)
            """,
            ("ext-sub-del", "d@example.com", "cus_del", datetime.now(UTC).isoformat()),
        )
        await db.execute(
            """
            INSERT INTO subscriptions(
                user_id, stripe_subscription_id, plan, status,
                trial_start, trial_end, current_period_end
            ) VALUES (?, ?, ?, ?, ?, ?, ?)
            """,
            (1, "sub_delete", "monthly", "active", None, None, None),
        )
        await db.commit()

    event = {
        "type": "customer.subscription.deleted",
        "data": {"object": {"id": "sub_delete"}},
    }

    with patch(
        "app.routes.webhooks.stripe.Webhook.construct_event", return_value=event
    ):
        response = await client.post(
            "/api/v1/webhooks/stripe",
            content=b"{}",
            headers={"stripe-signature": "sig"},
        )

    assert response.status_code == 200

    async with aiosqlite.connect(db_path) as db:
        cursor = await db.execute(
            "SELECT status FROM subscriptions WHERE stripe_subscription_id = ?",
            ("sub_delete",),
        )
        row = await cursor.fetchone()
        assert row is not None
        status = row[0]
        assert status == "cancelled"


async def test_webhook_payment_failed_sets_past_due(
    client: AsyncClient, db_path: str
) -> None:
    async with aiosqlite.connect(db_path) as db:
        await db.execute(
            """
            INSERT INTO users(extension_id, email, stripe_customer_id, created_at)
            VALUES (?, ?, ?, ?)
            """,
            (
                "ext-sub-fail",
                "f@example.com",
                "cus_fail",
                datetime.now(UTC).isoformat(),
            ),
        )
        await db.execute(
            """
            INSERT INTO subscriptions(
                user_id, stripe_subscription_id, plan, status,
                trial_start, trial_end, current_period_end
            ) VALUES (?, ?, ?, ?, ?, ?, ?)
            """,
            (1, "sub_fail", "monthly", "active", None, None, None),
        )
        await db.commit()

    event = {
        "type": "invoice.payment_failed",
        "data": {"object": {"subscription": "sub_fail"}},
    }

    with patch(
        "app.routes.webhooks.stripe.Webhook.construct_event", return_value=event
    ):
        response = await client.post(
            "/api/v1/webhooks/stripe",
            content=b"{}",
            headers={"stripe-signature": "sig"},
        )

    assert response.status_code == 200

    async with aiosqlite.connect(db_path) as db:
        cursor = await db.execute(
            "SELECT status FROM subscriptions WHERE stripe_subscription_id = ?",
            ("sub_fail",),
        )
        row = await cursor.fetchone()
        assert row is not None
        status = row[0]
        assert status == "past_due"


async def test_webhook_invalid_signature_returns_400(client: AsyncClient) -> None:
    with patch(
        "app.routes.webhooks.stripe.Webhook.construct_event",
        side_effect=Exception("invalid signature"),
    ):
        response = await client.post(
            "/api/v1/webhooks/stripe",
            content=b"{}",
            headers={"stripe-signature": "bad"},
        )

    assert response.status_code == 400
