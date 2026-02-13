from __future__ import annotations

import os
from datetime import UTC, datetime
from typing import Any

import jwt
from fastapi import Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer


ALGORITHM = "HS256"
DEFAULT_DEV_SECRET = "dev-jwt-secret"
bearer_scheme = HTTPBearer(auto_error=False)


def get_jwt_secret() -> str:
    return os.getenv("JWT_SECRET", DEFAULT_DEV_SECRET)


def create_license_token(
    user_id: int,
    tier: str,
    features: list[str],
    trial: bool,
    expires_at: str,
) -> str:
    issued_at = datetime.now(UTC).isoformat()
    payload: dict[str, Any] = {
        "user_id": user_id,
        "tier": tier,
        "features": features,
        "trial": trial,
        "expires_at": expires_at,
        "issued_at": issued_at,
    }
    return jwt.encode(payload, get_jwt_secret(), algorithm=ALGORITHM)


def decode_license_token(token: str) -> dict[str, Any]:
    return jwt.decode(token, get_jwt_secret(), algorithms=[ALGORITHM])


def _unauthorized() -> HTTPException:
    return HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Invalid or missing token",
    )


def get_token_claims(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
) -> dict[str, Any]:
    if credentials is None:
        raise _unauthorized()
    try:
        return decode_license_token(credentials.credentials)
    except jwt.PyJWTError as exc:
        raise _unauthorized() from exc
