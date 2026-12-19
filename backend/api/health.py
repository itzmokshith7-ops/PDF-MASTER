from typing import Literal

from fastapi import APIRouter, Request, Response
from pydantic import BaseModel

router = APIRouter()


class Health(BaseModel):
    status: Literal["ok"] = "ok"
    service: Literal["pdf-master-api"] = "pdf-master-api"
    version: str


@router.get("/health", response_model=Health, tags=["System"])
def health(request: Request, response: Response) -> Health:
    response.headers["Cache-Control"] = "no-store"
    return Health(version=request.app.version)
