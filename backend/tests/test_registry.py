import unittest

import httpx

from backend.main import app


class RegistryTests(unittest.IsolatedAsyncioTestCase):
    async def test_manifest_routes_and_openapi(self):
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://127.0.0.1") as client:
            items = (await client.get("/api/v1/tools")).json()
            self.assertEqual(len({item["id"] for item in items}), 110)
            self.assertEqual(sum(item["category"] == "organize" for item in items), 23)
            paths = (await client.get("/api/v1/openapi.json")).json()["paths"]
            for item in items:
                route = ("/api/v1/ai/tools/" if item["category"] == "ai" else "/api/v1/pdf/") + item["id"]
                self.assertEqual((await client.get(route)).json(), item)
                self.assertEqual(paths[route]["get"]["summary"], item["name"])
                self.assertEqual(item["location"], "local" if item["category"] == "ai" else "browser")
                self.assertEqual((await client.post(route)).status_code, 405)
