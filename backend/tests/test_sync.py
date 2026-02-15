from __future__ import annotations

import json
from datetime import UTC, datetime, timedelta

import aiosqlite
from httpx import AsyncClient

from app.auth import create_license_token


def _make_token(user_id: int = 1) -> str:
    return create_license_token(
        user_id=user_id,
        tier="premium",
        features=["sync"],
        trial=False,
        expires_at=(datetime.now(UTC) + timedelta(days=30)).isoformat(),
    )


def _auth(user_id: int = 1) -> dict[str, str]:
    return {"Authorization": f"Bearer {_make_token(user_id)}"}


# ── Push ──────────────────────────────────────────────────────────────


async def test_push_history_upserts(client: AsyncClient) -> None:
    payload = {
        "history": [
            {
                "url": "https://example.com/a",
                "title": "Page A",
                "domain": "example.com",
                "topics": ["tech", "ai"],
                "dwellMs": 5000,
                "scrollDepth": 0.8,
                "visitCount": 3,
                "lastVisit": 1700000000000,
                "updatedAt": 1700000000000,
            }
        ],
    }
    r1 = await client.post("/api/v1/sync/push", json=payload, headers=_auth())
    assert r1.status_code == 200
    assert r1.json()["ok"] is True

    payload["history"][0]["visitCount"] = 5
    payload["history"][0]["updatedAt"] = 1700000001000
    r2 = await client.post("/api/v1/sync/push", json=payload, headers=_auth())
    assert r2.status_code == 200

    pull = await client.get("/api/v1/sync/pull?since=0", headers=_auth())
    history = pull.json()["history"]
    assert len(history) == 1
    assert history[0]["visitCount"] == 5


async def test_push_feedback_deduplicates(client: AsyncClient) -> None:
    payload = {
        "feedback": [
            {
                "type": "positive",
                "topics": ["python"],
                "url": "https://example.com/b",
                "timestamp": 1700000000000,
                "updatedAt": 1700000000000,
            },
            {
                "type": "positive",
                "topics": ["python"],
                "url": "https://example.com/b",
                "timestamp": 1700000000000,
                "updatedAt": 1700000000000,
            },
        ],
    }
    r = await client.post("/api/v1/sync/push", json=payload, headers=_auth())
    assert r.status_code == 200

    pull = await client.get("/api/v1/sync/pull?since=0", headers=_auth())
    assert len(pull.json()["feedback"]) == 1


async def test_push_embeddings_upserts(client: AsyncClient) -> None:
    payload = {
        "embeddings": [
            {
                "version": 1,
                "vector": {"tech": 0.8, "ai": 0.6},
                "createdAt": 1700000000000,
                "signalCount": 100,
                "updatedAt": 1700000000000,
            }
        ],
    }
    r = await client.post("/api/v1/sync/push", json=payload, headers=_auth())
    assert r.status_code == 200

    payload["embeddings"][0]["signalCount"] = 200
    payload["embeddings"][0]["updatedAt"] = 1700000001000
    await client.post("/api/v1/sync/push", json=payload, headers=_auth())

    pull = await client.get("/api/v1/sync/pull?since=0", headers=_auth())
    embeddings = pull.json()["embeddings"]
    assert len(embeddings) == 1
    assert embeddings[0]["signalCount"] == 200


async def test_push_requires_auth(client: AsyncClient) -> None:
    r = await client.post("/api/v1/sync/push", json={"history": []})
    assert r.status_code == 401


async def test_push_mixed_stores(client: AsyncClient) -> None:
    payload = {
        "history": [
            {
                "url": "https://example.com/c",
                "title": "Page C",
                "domain": "example.com",
                "topics": ["rust"],
                "dwellMs": 3000,
                "scrollDepth": 0.5,
                "visitCount": 1,
                "lastVisit": 1700000000000,
                "updatedAt": 1700000000000,
            }
        ],
        "feedback": [
            {
                "type": "negative",
                "topics": ["spam"],
                "url": "https://example.com/d",
                "timestamp": 1700000000000,
                "updatedAt": 1700000000000,
            }
        ],
        "embeddings": [
            {
                "version": 2,
                "vector": {"rust": 0.9},
                "createdAt": 1700000000000,
                "signalCount": 50,
                "updatedAt": 1700000000000,
            }
        ],
    }
    r = await client.post("/api/v1/sync/push", json=payload, headers=_auth())
    assert r.status_code == 200

    pull = await client.get("/api/v1/sync/pull?since=0", headers=_auth())
    data = pull.json()
    assert len(data["history"]) == 1
    assert len(data["feedback"]) == 1
    assert len(data["embeddings"]) == 1


# ── Pull ──────────────────────────────────────────────────────────────


async def test_pull_returns_records_after_since(client: AsyncClient) -> None:
    payload = {
        "history": [
            {
                "url": "https://example.com/old",
                "title": "Old",
                "domain": "example.com",
                "topics": [],
                "dwellMs": 1000,
                "scrollDepth": 0.1,
                "visitCount": 1,
                "lastVisit": 1600000000000,
                "updatedAt": 1600000000000,
            },
            {
                "url": "https://example.com/new",
                "title": "New",
                "domain": "example.com",
                "topics": [],
                "dwellMs": 2000,
                "scrollDepth": 0.5,
                "visitCount": 1,
                "lastVisit": 1700000000000,
                "updatedAt": 1700000000000,
            },
        ],
    }
    await client.post("/api/v1/sync/push", json=payload, headers=_auth())

    pull = await client.get("/api/v1/sync/pull?since=1650000000000", headers=_auth())
    data = pull.json()
    assert len(data["history"]) == 1
    assert data["history"][0]["url"] == "https://example.com/new"


async def test_pull_scoped_to_user(client: AsyncClient) -> None:
    payload_u1 = {
        "history": [
            {
                "url": "https://example.com/u1",
                "title": "U1",
                "domain": "example.com",
                "topics": [],
                "dwellMs": 1000,
                "scrollDepth": 0.1,
                "visitCount": 1,
                "lastVisit": 1700000000000,
                "updatedAt": 1700000000000,
            }
        ],
    }
    payload_u2 = {
        "history": [
            {
                "url": "https://example.com/u2",
                "title": "U2",
                "domain": "example.com",
                "topics": [],
                "dwellMs": 1000,
                "scrollDepth": 0.1,
                "visitCount": 1,
                "lastVisit": 1700000000000,
                "updatedAt": 1700000000000,
            }
        ],
    }
    await client.post("/api/v1/sync/push", json=payload_u1, headers=_auth(1))
    await client.post("/api/v1/sync/push", json=payload_u2, headers=_auth(2))

    pull_u1 = await client.get("/api/v1/sync/pull?since=0", headers=_auth(1))
    assert len(pull_u1.json()["history"]) == 1
    assert pull_u1.json()["history"][0]["url"] == "https://example.com/u1"

    pull_u2 = await client.get("/api/v1/sync/pull?since=0", headers=_auth(2))
    assert len(pull_u2.json()["history"]) == 1
    assert pull_u2.json()["history"][0]["url"] == "https://example.com/u2"


async def test_pull_requires_auth(client: AsyncClient) -> None:
    r = await client.get("/api/v1/sync/pull?since=0")
    assert r.status_code == 401


async def test_pull_empty_returns_empty_arrays(client: AsyncClient) -> None:
    pull = await client.get("/api/v1/sync/pull?since=0", headers=_auth())
    data = pull.json()
    assert data == {"history": [], "feedback": [], "embeddings": []}


# ── Delete ────────────────────────────────────────────────────────────


async def test_delete_removes_all_user_data(client: AsyncClient) -> None:
    payload = {
        "history": [
            {
                "url": "https://example.com/del",
                "title": "Del",
                "domain": "example.com",
                "topics": ["test"],
                "dwellMs": 1000,
                "scrollDepth": 0.5,
                "visitCount": 1,
                "lastVisit": 1700000000000,
                "updatedAt": 1700000000000,
            }
        ],
        "feedback": [
            {
                "type": "positive",
                "topics": ["test"],
                "url": "https://example.com/del",
                "timestamp": 1700000000000,
                "updatedAt": 1700000000000,
            }
        ],
        "embeddings": [
            {
                "version": 1,
                "vector": {"test": 1.0},
                "createdAt": 1700000000000,
                "signalCount": 10,
                "updatedAt": 1700000000000,
            }
        ],
    }
    await client.post("/api/v1/sync/push", json=payload, headers=_auth())

    r = await client.delete("/api/v1/sync/data", headers=_auth())
    assert r.status_code == 200
    assert r.json()["ok"] is True

    pull = await client.get("/api/v1/sync/pull?since=0", headers=_auth())
    data = pull.json()
    assert data["history"] == []
    assert data["feedback"] == []
    assert data["embeddings"] == []


async def test_delete_scoped_to_user(client: AsyncClient) -> None:
    payload_u1 = {
        "history": [
            {
                "url": "https://example.com/keep",
                "title": "Keep",
                "domain": "example.com",
                "topics": [],
                "dwellMs": 1000,
                "scrollDepth": 0.1,
                "visitCount": 1,
                "lastVisit": 1700000000000,
                "updatedAt": 1700000000000,
            }
        ],
    }
    payload_u2 = {
        "history": [
            {
                "url": "https://example.com/gone",
                "title": "Gone",
                "domain": "example.com",
                "topics": [],
                "dwellMs": 1000,
                "scrollDepth": 0.1,
                "visitCount": 1,
                "lastVisit": 1700000000000,
                "updatedAt": 1700000000000,
            }
        ],
    }
    await client.post("/api/v1/sync/push", json=payload_u1, headers=_auth(1))
    await client.post("/api/v1/sync/push", json=payload_u2, headers=_auth(2))

    await client.delete("/api/v1/sync/data", headers=_auth(2))

    pull_u1 = await client.get("/api/v1/sync/pull?since=0", headers=_auth(1))
    assert len(pull_u1.json()["history"]) == 1

    pull_u2 = await client.get("/api/v1/sync/pull?since=0", headers=_auth(2))
    assert pull_u2.json()["history"] == []


async def test_delete_requires_auth(client: AsyncClient) -> None:
    r = await client.delete("/api/v1/sync/data")
    assert r.status_code == 401
