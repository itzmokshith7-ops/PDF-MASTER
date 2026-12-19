import json
import unittest
from backend.telemetry import ApiCounters


class TelemetryTests(unittest.IsolatedAsyncioTestCase):
    async def test_private_window(self):
        async def sample(scope, receive, send):
            await send({"type":"http.response.start","status":503})

        async def sink(message):
            self.assertEqual(message["status"],503)

        with self.assertLogs("uvicorn.error",level="INFO") as logs:
            await ApiCounters(sample)({"type":"http","path":"/api/private-id","query_string":b"token=private-value"},None,sink)
        entry = logs.records[0].getMessage()
        self.assertNotIn("private",entry)
        self.assertEqual(json.loads(entry)["server_error"],1)
