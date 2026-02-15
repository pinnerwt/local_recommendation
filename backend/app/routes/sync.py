from __future__ import annotations

import hashlib
import json
from typing import Any

from fastapi import APIRouter, Depends, Query
from pydantic import BaseModel

from app.auth import get_token_claims
from app.db import get_db

router = APIRouter(prefix="/api/v1/sync", tags=["sync"])


class HistoryItem(BaseModel):
    url: str
    title: str
    domain: str
    topics: list[str]
    dwellMs: int
    scrollDepth: float
    visitCount: int
    lastVisit: int
    updatedAt: int


class FeedbackItem(BaseModel):
    type: str
    topics: list[str]
    url: str
    timestamp: int
    updatedAt: int


class EmbeddingItem(BaseModel):
    version: int
    vector: dict[str, float]
    createdAt: int
    signalCount: int
    updatedAt: int


class PushPayload(BaseModel):
    history: list[HistoryItem] | None = None
    feedback: list[FeedbackItem] | None = None
    embeddings: list[EmbeddingItem] | None = None


def _feedback_dedup_key(item: FeedbackItem) -> str:
    raw = f"{item.type}:{item.url}:{item.timestamp}"
    return hashlib.sha256(raw.encode()).hexdigest()[:32]


@router.post("/push")
async def push(
    payload: PushPayload,
    claims: dict[str, Any] = Depends(get_token_claims),
) -> dict[str, bool]:
    user_id = claims["user_id"]

    async with get_db() as db:
        if payload.history:
            for h in payload.history:
                await db.execute(
                    """
                    INSERT INTO sync_history
                        (user_id, url, title, domain, topics, dwell_ms,
                         scroll_depth, visit_count, last_visit, updated_at)
                    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                    ON CONFLICT(user_id, url) DO UPDATE SET
                        title = excluded.title,
                        domain = excluded.domain,
                        topics = excluded.topics,
                        dwell_ms = excluded.dwell_ms,
                        scroll_depth = excluded.scroll_depth,
                        visit_count = excluded.visit_count,
                        last_visit = excluded.last_visit,
                        updated_at = excluded.updated_at
                    """,
                    (
                        user_id,
                        h.url,
                        h.title,
                        h.domain,
                        json.dumps(h.topics),
                        h.dwellMs,
                        h.scrollDepth,
                        h.visitCount,
                        h.lastVisit,
                        h.updatedAt,
                    ),
                )

        if payload.feedback:
            for f in payload.feedback:
                key = _feedback_dedup_key(f)
                await db.execute(
                    """
                    INSERT INTO sync_feedback
                        (user_id, type, topics, url, timestamp, updated_at, dedup_key)
                    VALUES (?, ?, ?, ?, ?, ?, ?)
                    ON CONFLICT(user_id, dedup_key) DO NOTHING
                    """,
                    (
                        user_id,
                        f.type,
                        json.dumps(f.topics),
                        f.url,
                        f.timestamp,
                        f.updatedAt,
                        key,
                    ),
                )

        if payload.embeddings:
            for e in payload.embeddings:
                await db.execute(
                    """
                    INSERT INTO sync_embeddings
                        (user_id, version, vector, created_at, signal_count, updated_at)
                    VALUES (?, ?, ?, ?, ?, ?)
                    ON CONFLICT(user_id, version) DO UPDATE SET
                        vector = excluded.vector,
                        created_at = excluded.created_at,
                        signal_count = excluded.signal_count,
                        updated_at = excluded.updated_at
                    """,
                    (
                        user_id,
                        e.version,
                        json.dumps(e.vector),
                        e.createdAt,
                        e.signalCount,
                        e.updatedAt,
                    ),
                )

        await db.commit()

    return {"ok": True}


@router.get("/pull")
async def pull(
    since: int = Query(default=0),
    claims: dict[str, Any] = Depends(get_token_claims),
) -> dict[str, Any]:
    user_id = claims["user_id"]

    async with get_db() as db:
        cursor = await db.execute(
            """
            SELECT url, title, domain, topics, dwell_ms, scroll_depth,
                   visit_count, last_visit, updated_at
            FROM sync_history
            WHERE user_id = ? AND updated_at > ?
            """,
            (user_id, since),
        )
        history_rows = await cursor.fetchall()

        cursor = await db.execute(
            """
            SELECT type, topics, url, timestamp, updated_at
            FROM sync_feedback
            WHERE user_id = ? AND updated_at > ?
            """,
            (user_id, since),
        )
        feedback_rows = await cursor.fetchall()

        cursor = await db.execute(
            """
            SELECT version, vector, created_at, signal_count, updated_at
            FROM sync_embeddings
            WHERE user_id = ? AND updated_at > ?
            """,
            (user_id, since),
        )
        embedding_rows = await cursor.fetchall()

    history = [
        {
            "url": r["url"],
            "title": r["title"],
            "domain": r["domain"],
            "topics": json.loads(r["topics"]),
            "dwellMs": r["dwell_ms"],
            "scrollDepth": r["scroll_depth"],
            "visitCount": r["visit_count"],
            "lastVisit": r["last_visit"],
            "updatedAt": r["updated_at"],
        }
        for r in history_rows
    ]

    feedback = [
        {
            "type": r["type"],
            "topics": json.loads(r["topics"]),
            "url": r["url"],
            "timestamp": r["timestamp"],
            "updatedAt": r["updated_at"],
        }
        for r in feedback_rows
    ]

    embeddings = [
        {
            "version": r["version"],
            "vector": json.loads(r["vector"]),
            "createdAt": r["created_at"],
            "signalCount": r["signal_count"],
            "updatedAt": r["updated_at"],
        }
        for r in embedding_rows
    ]

    return {"history": history, "feedback": feedback, "embeddings": embeddings}


@router.delete("/data")
async def delete_data(
    claims: dict[str, Any] = Depends(get_token_claims),
) -> dict[str, bool]:
    user_id = claims["user_id"]

    async with get_db() as db:
        await db.execute("DELETE FROM sync_history WHERE user_id = ?", (user_id,))
        await db.execute("DELETE FROM sync_feedback WHERE user_id = ?", (user_id,))
        await db.execute("DELETE FROM sync_embeddings WHERE user_id = ?", (user_id,))
        await db.commit()

    return {"ok": True}
