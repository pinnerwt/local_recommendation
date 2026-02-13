from __future__ import annotations

import os
from typing import Any

import stripe
from fastapi import APIRouter, Depends, HTTPException, status

from app.auth import get_token_claims
from app.db import get_db

router = APIRouter(prefix="/api/v1", tags=["billing"])


@router.get("/billing-portal")
async def create_billing_portal(
    claims: dict[str, Any] = Depends(get_token_claims),
) -> dict[str, str]:
    stripe.api_key = os.getenv("STRIPE_SECRET_KEY", "")
    user_id = int(claims["user_id"])

    async with get_db() as db:
        cursor = await db.execute(
            "SELECT stripe_customer_id FROM users WHERE id = ?", (user_id,)
        )
        user = await cursor.fetchone()

    if not user or not user["stripe_customer_id"]:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST, detail="No Stripe customer found"
        )

    session = stripe.billing_portal.Session.create(
        customer=user["stripe_customer_id"],
        return_url=os.getenv("CHECKOUT_SUCCESS_URL", "https://example.com/success"),
    )
    portal_url = session["url"] if isinstance(session, dict) else session.url
    return {"portal_url": portal_url}
