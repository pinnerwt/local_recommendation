from __future__ import annotations

import os
from datetime import UTC, datetime
from typing import Any, Literal

import stripe
from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel

from app.auth import get_token_claims
from app.db import get_db

router = APIRouter(prefix="/api/v1/checkout", tags=["checkout"])


class CheckoutRequest(BaseModel):
    extension_id: str
    plan: Literal["monthly", "annual"]
    email: str


@router.post("/create")
async def create_checkout_session(
    payload: CheckoutRequest,
    claims: dict[str, Any] = Depends(get_token_claims),
) -> dict[str, str]:
    stripe.api_key = os.getenv("STRIPE_SECRET_KEY", "")
    price_id = (
        os.getenv("STRIPE_MONTHLY_PRICE_ID")
        if payload.plan == "monthly"
        else os.getenv("STRIPE_ANNUAL_PRICE_ID")
    )
    if not price_id:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail="Missing price id"
        )

    user_id_from_token = int(claims["user_id"])
    async with get_db() as db:
        cursor = await db.execute(
            "SELECT id FROM users WHERE extension_id = ?", (payload.extension_id,)
        )
        user = await cursor.fetchone()

        if user:
            user_id = user["id"]
            await db.execute(
                "UPDATE users SET email = ? WHERE id = ?", (str(payload.email), user_id)
            )
        else:
            cursor = await db.execute(
                """
                INSERT INTO users(extension_id, email, stripe_customer_id, created_at)
                VALUES (?, ?, NULL, ?)
                """,
                (
                    payload.extension_id,
                    str(payload.email),
                    datetime.now(UTC).isoformat(),
                ),
            )
            user_id = cursor.lastrowid

        await db.commit()

    if user_id != user_id_from_token:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Token and extension do not match",
        )

    session = stripe.checkout.Session.create(
        mode="subscription",
        payment_method_types=["card"],
        line_items=[{"price": price_id, "quantity": 1}],
        customer_email=str(payload.email),
        success_url=os.getenv("CHECKOUT_SUCCESS_URL", "https://example.com/success"),
        cancel_url=os.getenv("CHECKOUT_CANCEL_URL", "https://example.com/cancel"),
        metadata={"extension_id": payload.extension_id, "user_id": str(user_id)},
    )

    checkout_url = session["url"] if isinstance(session, dict) else session.url
    return {"checkout_url": checkout_url}
