"""Emit bounded API counters and error codes without request data or identifiers."""
import json
import logging
import time

log = logging.getLogger("uvicorn.error")


class ApiCounters:
    def __init__(self, app):
        self.app = app
        self.started = time.monotonic()
        self.counts = {"success": 0, "client_error": 0, "server_error": 0}
        self.total_ms = 0.0

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http" or not scope["path"].startswith("/api/"):
            return await self.app(scope, receive, send)
        status = 500
        started = time.monotonic()

        async def capture(message):
            nonlocal status
            if message["type"] == "http.response.start":
                status = message["status"]
            await send(message)

        try:
            await self.app(scope, receive, capture)
        except Exception:
            status = 500
            raise
        finally:
            now = time.monotonic()
            group = "server_error" if status >= 500 else "client_error" if status >= 400 else "success"
            self.counts[group] += 1
            self.total_ms += (now - started) * 1000
            if status >= 500 or now - self.started >= 60:
                count = sum(self.counts.values())
                log.info(json.dumps({"event":"api_window", **self.counts,
                                     "seconds":round(now - self.started, 2),
                                     "mean_ms":round(self.total_ms / count, 1)}))
                self.started = now
                self.total_ms = 0.0
                for key in self.counts:
                    self.counts[key] = 0
