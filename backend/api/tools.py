"""Generate catalog routes and OpenAPI descriptions from the frontend manifests."""
import json
from pathlib import Path

from fastapi import APIRouter

manifest_root = Path(__file__).resolve().parents[2] / "frontend" / "modules" / "tools" / "manifests"


def describe(manifest):
    def read_manifest():
        return manifest
    return read_manifest


def catalog(*, browser_only=False):
    router = APIRouter(tags=["Tool manifests"])
    manifests = [json.loads(path.read_text(encoding="utf-8")) for path in sorted(manifest_root.glob("*/*.json"))]
    if browser_only:
        manifests = [item for item in manifests if item["location"] == "browser"]

    @router.get("/tools", summary="List available tools")
    def list_tools():
        return manifests

    for item in manifests:
        path = "/ai/tools/" if item["category"] == "ai" else "/pdf/"
        router.add_api_route(
            path + item["id"], describe(item), methods=["GET"],
            name="describe_" + item["id"].replace("-", "_"), summary=item["name"],
            description=item["description"] + " Returns the settings and processing location.",
        )
    return router
