from __future__ import annotations

from collections.abc import AsyncGenerator
from datetime import UTC, datetime, timedelta
from pathlib import Path

import pytest
import pytest_asyncio
from httpx import ASGITransport, AsyncClient

from app.db import init_db
from app.main import create_app


@pytest.fixture
def db_path(tmp_path: Path) -> str:
    return str(tmp_path / "test.db")


@pytest.fixture(autouse=True)
def env_setup(monkeypatch: pytest.MonkeyPatch, db_path: str) -> None:
    monkeypatch.setenv("DB_PATH", db_path)
    monkeypatch.setenv("JWT_SECRET", "test-secret-key-that-is-long-enough-123")
    monkeypatch.setenv("STRIPE_SECRET_KEY", "sk_test_123")
    monkeypatch.setenv("STRIPE_WEBHOOK_SECRET", "whsec_123")
    monkeypatch.setenv("STRIPE_MONTHLY_PRICE_ID", "price_monthly")
    monkeypatch.setenv("STRIPE_ANNUAL_PRICE_ID", "price_annual")
    monkeypatch.setenv("CHECKOUT_SUCCESS_URL", "https://example.com/success")
    monkeypatch.setenv("CHECKOUT_CANCEL_URL", "https://example.com/cancel")
    monkeypatch.setenv(
        "DEPLOYMENT_DATE",
        (datetime.now(UTC) - timedelta(days=45)).isoformat(),
    )


@pytest_asyncio.fixture
async def client() -> AsyncGenerator[AsyncClient, None]:
    app = create_app()
    await init_db()
    transport = ASGITransport(app=app)
    async with AsyncClient(transport=transport, base_url="http://test") as async_client:
        yield async_client
