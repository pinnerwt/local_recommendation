from __future__ import annotations

import os
from datetime import UTC, datetime
from typing import Any

import stripe
from fastapi import APIRouter, Header, HTTPException, Request, status

from app.db import get_db

router = APIRouter(prefix="/api/v1/webhooks", tags=["webhooks"])


def _plan_from_subscription_object(subscription: dict[str, Any]) -> str:
    try:
        interval = subscription["items"]["data"][0]["price"]["recurring"]["interval"]
        return "annual" if interval == "year" else "monthly"
    except (KeyError, IndexError, TypeError):
        return "monthly"


def _iso_from_unix(timestamp: int | None) -> str | None:
    if not timestamp:
        return None
    return datetime.fromtimestamp(timestamp, tz=UTC).isoformat()


@router.post("/stripe")
async def stripe_webhook(
    request: Request,
    stripe_signature: str = Header(alias="stripe-signature"),
) -> dict[str, bool]:
    stripe.api_key = os.getenv("STRIPE_SECRET_KEY", "")
    payload = await request.body()
    webhook_secret = os.getenv("STRIPE_WEBHOOK_SECRET", "")

    try:
        event = stripe.Webhook.construct_event(
            payload, stripe_signature, webhook_secret
        )
    except Exception as exc:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid signature"
        ) from exc

    event_type = event.get("type")
    data = event.get("data", {}).get("object", {})

    async with get_db() as db:
        if event_type == "checkout.session.completed":
            metadata = data.get("metadata", {})
            extension_id = metadata.get("extension_id")
            user_id = metadata.get("user_id")
            subscription_id = data.get("subscription")
            customer_id = data.get("customer")

            if user_id:
                await db.execute(
                    "UPDATE users SET stripe_customer_id = ? WHERE id = ?",
                    (customer_id, int(user_id)),
                )
            elif extension_id:
                await db.execute(
                    "UPDATE users SET stripe_customer_id = ? WHERE extension_id = ?",
                    (customer_id, extension_id),
                )

            if subscription_id:
                cursor = await db.execute(
                    "SELECT id FROM subscriptions WHERE stripe_subscription_id = ?",
                    (subscription_id,),
                )
                existing = await cursor.fetchone()
                if not existing:
                    resolved_user_id = int(user_id) if user_id else None
                    if resolved_user_id is None and extension_id:
                        user_cursor = await db.execute(
                            "SELECT id FROM users WHERE extension_id = ?",
                            (extension_id,),
                        )
                        row = await user_cursor.fetchone()
                        resolved_user_id = row["id"] if row else None
                    if resolved_user_id is not None:
                        await db.execute(
                            """
                            INSERT INTO subscriptions(
                                user_id, stripe_subscription_id, plan, status,
                                trial_start, trial_end, current_period_end
                            ) VALUES (?, ?, ?, ?, ?, ?, ?)
                            """,
                            (
                                resolved_user_id,
                                subscription_id,
                                "monthly",
                                "active",
                                None,
                                None,
                                None,
                            ),
                        )

        elif event_type == "customer.subscription.updated":
            subscription_id = data.get("id")
            subscription_status = data.get("status", "active")
            plan = _plan_from_subscription_object(data)
            period_end = _iso_from_unix(data.get("current_period_end"))

            cursor = await db.execute(
                "SELECT id FROM subscriptions WHERE stripe_subscription_id = ?",
                (subscription_id,),
            )
            existing = await cursor.fetchone()

            if existing:
                await db.execute(
                    """
                    UPDATE subscriptions
                    SET status = ?, plan = ?, current_period_end = ?
                    WHERE stripe_subscription_id = ?
                    """,
                    (subscription_status, plan, period_end, subscription_id),
                )
            else:
                customer_id = data.get("customer")
                user_cursor = await db.execute(
                    "SELECT id FROM users WHERE stripe_customer_id = ?", (customer_id,)
                )
                user = await user_cursor.fetchone()
                if user:
                    await db.execute(
                        """
                        INSERT INTO subscriptions(
                            user_id, stripe_subscription_id, plan, status,
                            trial_start, trial_end, current_period_end
                        ) VALUES (?, ?, ?, ?, ?, ?, ?)
                        """,
                        (
                            user["id"],
                            subscription_id,
                            plan,
                            subscription_status,
                            None,
                            None,
                            period_end,
                        ),
                    )

        elif event_type == "customer.subscription.deleted":
            subscription_id = data.get("id")
            await db.execute(
                "UPDATE subscriptions SET status = 'cancelled' WHERE stripe_subscription_id = ?",
                (subscription_id,),
            )

        elif event_type == "invoice.payment_failed":
            subscription_id = data.get("subscription")
            await db.execute(
                "UPDATE subscriptions SET status = 'past_due' WHERE stripe_subscription_id = ?",
                (subscription_id,),
            )

        await db.commit()

    return {"received": True}
