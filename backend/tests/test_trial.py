from __future__ import annotations

from datetime import UTC, datetime, timedelta

from httpx import AsyncClient


async def test_activate_trial_success(client: AsyncClient) -> None:
    response = await client.post(
        "/api/v1/trial/activate",
        json={"extension_id": "ext-1", "fingerprint": "fp-1"},
        headers={"x-forwarded-for": "1.2.3.4"},
    )

    data = response.json()
    assert response.status_code == 201
    assert data["tier"] == "premium"
    assert data["trial"] is True
    assert isinstance(data["license_token"], str)
    assert datetime.fromisoformat(data["expires_at"])


async def test_activate_trial_duplicate_fingerprint(client: AsyncClient) -> None:
    payload = {"extension_id": "ext-1", "fingerprint": "fp-dup"}
    headers = {"x-forwarded-for": "1.2.3.4"}

    first = await client.post("/api/v1/trial/activate", json=payload, headers=headers)
    second = await client.post("/api/v1/trial/activate", json=payload, headers=headers)

    assert first.status_code == 201
    assert second.status_code == 409


async def test_activate_trial_uses_grandfathering_window(
    client: AsyncClient, monkeypatch
) -> None:
    monkeypatch.setenv("DEPLOYMENT_DATE", datetime.now(UTC).isoformat())

    response = await client.post(
        "/api/v1/trial/activate",
        json={"extension_id": "ext-gf", "fingerprint": "fp-gf"},
        headers={"x-forwarded-for": "7.7.7.7"},
    )

    data = response.json()
    expires_at = datetime.fromisoformat(data["expires_at"])
    delta = expires_at - datetime.now(UTC)

    assert response.status_code == 201
    assert timedelta(days=29, hours=23) <= delta <= timedelta(days=30, minutes=1)


async def test_activate_trial_rate_limit_per_ip(client: AsyncClient) -> None:
    headers = {"x-forwarded-for": "9.9.9.9"}
    for idx in range(5):
        response = await client.post(
            "/api/v1/trial/activate",
            json={"extension_id": f"ext-{idx}", "fingerprint": f"fp-{idx}"},
            headers=headers,
        )
        assert response.status_code == 201

    blocked = await client.post(
        "/api/v1/trial/activate",
        json={"extension_id": "ext-block", "fingerprint": "fp-block"},
        headers=headers,
    )
    assert blocked.status_code == 429
