from __future__ import annotations

from collections.abc import AsyncGenerator
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.db import init_db
from app.routes.billing import router as billing_router
from app.routes.checkout import router as checkout_router
from app.routes.health import router as health_router
from app.routes.license import router as license_router
from app.routes.trial import router as trial_router
from app.routes.sync import router as sync_router
from app.routes.webhooks import router as webhooks_router


@asynccontextmanager
async def lifespan(_: FastAPI) -> AsyncGenerator[None, None]:
    await init_db()
    yield


def create_app() -> FastAPI:
    app = FastAPI(title="Subscription Backend", lifespan=lifespan)

    app.add_middleware(
        CORSMiddleware,
        allow_origins=["*"],
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    app.include_router(health_router)
    app.include_router(trial_router)
    app.include_router(license_router)
    app.include_router(checkout_router)
    app.include_router(webhooks_router)
    app.include_router(billing_router)
    app.include_router(sync_router)

    return app


app = create_app()
