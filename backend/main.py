from fastapi import FastAPI
from backend.telemetry import ApiCounters

from backend.api.ai import router as ai_router
from backend.api.ai_boundary import LocalAiBoundary
from backend.api.health import router as health_router
from backend.api.tools import catalog

app = FastAPI(
    title="PDF MASTER",
    version="0.1.0",
    openapi_url="/api/v1/openapi.json",
    docs_url=None,
    redoc_url=None,
)
app.include_router(health_router, prefix="/api/v1")
app.include_router(catalog(), prefix="/api/v1")


app.add_middleware(LocalAiBoundary)
app.include_router(ai_router, prefix="/api/v1")

app.add_middleware(ApiCounters)
