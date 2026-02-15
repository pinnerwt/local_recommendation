from __future__ import annotations

from datetime import UTC, datetime
from typing import Any

from fastapi import APIRouter, Depends

from app.auth import get_token_claims
from app.constants import ALL_FEATURES, FREE_FEATURES
from app.db import get_db

router = APIRouter(prefix="/api/v1/license", tags=["license"])


def _parse_datetime(value: str) -> datetime:
    parsed = datetime.fromisoformat(value)
    if parsed.tzinfo is None:
        parsed = parsed.replace(tzinfo=UTC)
    return parsed


@router.get("/validate")
async def validate_license(
    claims: dict[str, Any] = Depends(get_token_claims),
) -> dict[str, Any]:
    user_id = claims.get("user_id")
    async with get_db() as db:
        cursor = await db.execute(
            """
            SELECT status FROM subscriptions
            WHERE user_id = ?
            ORDER BY id DESC
            LIMIT 1
            """,
            (user_id,),
        )
        row = await cursor.fetchone()

    if row and row["status"] in {"active", "past_due"}:
        return {
            "valid": True,
            "tier": "premium",
            "trial": False,
            "features_enabled": ALL_FEATURES,
        }

    trial = bool(claims.get("trial"))
    expires_at_raw = claims.get("expires_at")
    if trial and isinstance(expires_at_raw, str):
        if _parse_datetime(expires_at_raw) > datetime.now(UTC):
            return {
                "valid": True,
                "tier": "premium",
                "trial": True,
                "features_enabled": ALL_FEATURES,
                "expires_at": expires_at_raw,
            }

    return {
        "valid": True,
        "tier": "free",
        "trial": False,
        "features_enabled": FREE_FEATURES,
    }
