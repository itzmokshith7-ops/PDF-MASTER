"""Read-only catalog used by the HTTPS deployment. No local model routes."""
from fastapi import FastAPI
from backend.telemetry import ApiCounters
from backend.api.health import router as health
from backend.api.tools import catalog

app = FastAPI(title="PDF MASTER browser catalog", version="0.1.0",
              docs_url=None, redoc_url=None, openapi_url="/api/v1/openapi.json")
app.include_router(health, prefix="/api/v1")
app.include_router(catalog(browser_only=True), prefix="/api/v1")

app.add_middleware(ApiCounters)
