import unittest
import httpx
from backend.hosted import app


class HostedTests(unittest.IsolatedAsyncioTestCase):
    async def test_public_catalog_and_no_processing(self):
        async with httpx.AsyncClient(transport=httpx.ASGITransport(app=app),base_url="http://test") as client:
            tools=(await client.get("/api/v1/tools")).json()
            self.assertEqual(len(tools),105)
            self.assertTrue(all(t["location"]=="browser" for t in tools))
            paths=(await client.get("/api/v1/openapi.json")).json()["paths"]
            self.assertTrue(all(set(methods)=={"get"} for methods in paths.values()))
            self.assertFalse(any("/ai/" in path for path in paths))
            self.assertEqual((await client.post("/api/v1/ai/jobs",json={})).status_code,404)
            self.assertEqual((await client.post("/api/v1/pdf/rotate")).status_code,405)
