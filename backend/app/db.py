from __future__ import annotations

import os
from collections.abc import AsyncGenerator
from contextlib import asynccontextmanager

import aiosqlite


def get_db_path() -> str:
    return os.getenv("DB_PATH", "backend.db")


@asynccontextmanager
async def get_db() -> AsyncGenerator[aiosqlite.Connection, None]:
    db = await aiosqlite.connect(get_db_path())
    db.row_factory = aiosqlite.Row
    await db.execute("PRAGMA foreign_keys = ON")
    try:
        yield db
    finally:
        await db.close()


async def init_db() -> None:
    async with get_db() as db:
        await db.executescript(
            """
            CREATE TABLE IF NOT EXISTS users (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                extension_id TEXT UNIQUE NOT NULL,
                email TEXT NULL,
                stripe_customer_id TEXT NULL,
                created_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS subscriptions (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                user_id INTEGER NOT NULL,
                stripe_subscription_id TEXT NOT NULL,
                plan TEXT NOT NULL CHECK(plan IN ('monthly', 'annual')),
                status TEXT NOT NULL CHECK(status IN ('active', 'trial', 'past_due', 'cancelled')),
                trial_start TEXT NULL,
                trial_end TEXT NULL,
                current_period_end TEXT NULL,
                FOREIGN KEY(user_id) REFERENCES users(id)
            );

            CREATE TABLE IF NOT EXISTS trial_tracking (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                extension_fingerprint TEXT UNIQUE NOT NULL,
                trial_activated_at TEXT NOT NULL,
                ip_hash TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS sync_history (
                user_id INTEGER NOT NULL,
                url TEXT NOT NULL,
                title TEXT NOT NULL,
                domain TEXT NOT NULL,
                topics TEXT NOT NULL DEFAULT '[]',
                dwell_ms INTEGER NOT NULL DEFAULT 0,
                scroll_depth REAL NOT NULL DEFAULT 0,
                visit_count INTEGER NOT NULL DEFAULT 0,
                last_visit INTEGER NOT NULL DEFAULT 0,
                updated_at INTEGER NOT NULL DEFAULT 0,
                PRIMARY KEY (user_id, url)
            );

            CREATE TABLE IF NOT EXISTS sync_feedback (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                user_id INTEGER NOT NULL,
                type TEXT NOT NULL CHECK(type IN ('positive', 'negative')),
                topics TEXT NOT NULL DEFAULT '[]',
                url TEXT NOT NULL,
                timestamp INTEGER NOT NULL DEFAULT 0,
                updated_at INTEGER NOT NULL DEFAULT 0,
                dedup_key TEXT NOT NULL,
                UNIQUE(user_id, dedup_key)
            );

            CREATE TABLE IF NOT EXISTS sync_embeddings (
                user_id INTEGER NOT NULL,
                version INTEGER NOT NULL,
                vector TEXT NOT NULL DEFAULT '{}',
                created_at INTEGER NOT NULL DEFAULT 0,
                signal_count INTEGER NOT NULL DEFAULT 0,
                updated_at INTEGER NOT NULL DEFAULT 0,
                PRIMARY KEY (user_id, version)
            );
            """
        )
        await db.commit()
