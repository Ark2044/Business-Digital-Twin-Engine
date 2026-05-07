from __future__ import annotations

from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from .config import settings
from .db import Base, engine
from .routers import audit as audit_router
from .routers import events as events_router
from .routers import ingestion as ingestion_router
from .routers import query as query_router
from .routers import review as review_router
from .routers import ubid as ubid_router
from .seed import seed_if_empty


@asynccontextmanager
async def lifespan(app: FastAPI):
    Base.metadata.create_all(engine)
    if settings.SEED_ON_STARTUP:
        try:
            seed_if_empty()
        except Exception as exc:  # noqa: BLE001
            # Non-fatal: DB may already be fine; log and continue.
            print(f"[seed] skipped: {exc}")
    yield


app = FastAPI(
    title=settings.APP_NAME,
    version=settings.APP_VERSION,
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.CORS_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

api_prefix = "/api"
app.include_router(ingestion_router.router, prefix=api_prefix)
app.include_router(ubid_router.router, prefix=api_prefix)
app.include_router(review_router.router, prefix=api_prefix)
app.include_router(events_router.router, prefix=api_prefix)
app.include_router(query_router.router, prefix=api_prefix)
app.include_router(audit_router.router, prefix=api_prefix)


@app.get("/")
def health():
    return {
        "status": "ok",
        "app": settings.APP_NAME,
        "version": settings.APP_VERSION,
    }


@app.get("/api/health")
def api_health():
    return {"status": "ok"}


@app.post("/api/admin/reseed")
def reseed():
    from fastapi import HTTPException
    if not settings.ALLOW_ADMIN_RESEED:
        raise HTTPException(403, "Admin reseed is disabled")
    from .seed import seed_database  # lazy import to avoid circular
    summary = seed_database()
    return {"status": "reseeded", "summary": summary}
