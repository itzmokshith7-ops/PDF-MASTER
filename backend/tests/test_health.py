import unittest

import httpx

from backend.main import app


class HealthTests(unittest.IsolatedAsyncioTestCase):
    async def asyncSetUp(self):
        self.client = httpx.AsyncClient(
            transport=httpx.ASGITransport(app=app), base_url="http://test"
        )
        self.addAsyncCleanup(self.client.aclose)

    async def test_health_contract(self):
        response = await self.client.get("/api/v1/health")
        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.headers["cache-control"], "no-store")
        self.assertEqual(
            response.json(),
            {"status": "ok", "service": "pdf-master-api", "version": app.version},
        )

    async def test_post_is_rejected(self):
        response = await self.client.post("/api/v1/health")
        self.assertEqual(response.status_code, 405)

    async def test_schema_documents_versioned_route(self):
        response = await self.client.get("/api/v1/openapi.json")
        self.assertEqual(response.status_code, 200)
        self.assertIn("/api/v1/health", response.json()["paths"])
        self.assertEqual((await self.client.get("/api/health")).status_code, 404)
