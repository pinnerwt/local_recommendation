from __future__ import annotations

import hashlib
import os
from collections import deque
from datetime import UTC, datetime, timedelta

import aiosqlite
from fastapi import APIRouter, HTTPException, Request, status
from pydantic import BaseModel

from app.auth import create_license_token
from app.constants import (
    ALL_FEATURES,
    GRANDFATHERING_DURATION_DAYS,
    TRIAL_DURATION_DAYS,
)
from app.db import get_db

router = APIRouter(prefix="/api/v1/trial", tags=["trial"])

_RATE_WINDOW_SECONDS = 60
_RATE_LIMIT = 5
_request_timestamps: dict[str, deque[datetime]] = {}


class TrialActivateRequest(BaseModel):
    extension_id: str
    fingerprint: str


def _get_client_ip(request: Request) -> str:
    forwarded_for = request.headers.get("x-forwarded-for")
    if forwarded_for:
        return forwarded_for.split(",")[0].strip()
    if request.client:
        return request.client.host
    return "unknown"


def _is_rate_limited(ip: str) -> bool:
    now = datetime.now(UTC)
    queue = _request_timestamps.setdefault(ip, deque())
    threshold = now - timedelta(seconds=_RATE_WINDOW_SECONDS)
    while queue and queue[0] < threshold:
        queue.popleft()
    if len(queue) >= _RATE_LIMIT:
        return True
    queue.append(now)
    return False


def _resolve_trial_duration() -> int:
    deployment_date_raw = os.getenv("DEPLOYMENT_DATE")
    if not deployment_date_raw:
        return TRIAL_DURATION_DAYS
    try:
        deployment_date = datetime.fromisoformat(deployment_date_raw)
    except ValueError:
        return TRIAL_DURATION_DAYS
    if deployment_date.tzinfo is None:
        deployment_date = deployment_date.replace(tzinfo=UTC)
    if datetime.now(UTC) <= deployment_date + timedelta(
        days=GRANDFATHERING_DURATION_DAYS
    ):
        return GRANDFATHERING_DURATION_DAYS
    return TRIAL_DURATION_DAYS


@router.post("/activate", status_code=status.HTTP_201_CREATED)
async def activate_trial(
    payload: TrialActivateRequest, request: Request
) -> dict[str, str | bool]:
    ip_address = _get_client_ip(request)
    if _is_rate_limited(ip_address):
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS, detail="Rate limit exceeded"
        )

    activated_at = datetime.now(UTC)
    expires_at = activated_at + timedelta(days=_resolve_trial_duration())

    async with get_db() as db:
        try:
            await db.execute(
                """
                INSERT INTO trial_tracking(extension_fingerprint, trial_activated_at, ip_hash)
                VALUES (?, ?, ?)
                """,
                (
                    payload.fingerprint,
                    activated_at.isoformat(),
                    hashlib.sha256(ip_address.encode("utf-8")).hexdigest(),
                ),
            )
        except aiosqlite.IntegrityError as exc:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Trial already activated for this fingerprint",
            ) from exc

        existing_user_cursor = await db.execute(
            "SELECT id FROM users WHERE extension_id = ?",
            (payload.extension_id,),
        )
        existing_user = await existing_user_cursor.fetchone()

        if existing_user:
            user_id = int(existing_user["id"])
        else:
            cursor = await db.execute(
                """
                INSERT INTO users(extension_id, email, stripe_customer_id, created_at)
                VALUES (?, NULL, NULL, ?)
                """,
                (payload.extension_id, activated_at.isoformat()),
            )
            if cursor.lastrowid is None:
                raise HTTPException(
                    status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                    detail="Failed to create user",
                )
            user_id = int(cursor.lastrowid)

        await db.execute(
            """
            INSERT INTO subscriptions(
                user_id, stripe_subscription_id, plan, status,
                trial_start, trial_end, current_period_end
            ) VALUES (?, ?, ?, ?, ?, ?, ?)
            """,
            (
                user_id,
                f"trial-{payload.fingerprint}",
                "monthly",
                "trial",
                activated_at.isoformat(),
                expires_at.isoformat(),
                expires_at.isoformat(),
            ),
        )
        await db.commit()

    token = create_license_token(
        user_id=user_id,
        tier="premium",
        features=ALL_FEATURES,
        trial=True,
        expires_at=expires_at.isoformat(),
    )
    return {
        "license_token": token,
        "tier": "premium",
        "trial": True,
        "expires_at": expires_at.isoformat(),
    }
