"""Apply local origin and request size checks before reading AI inputs."""
from urllib.parse import urlsplit
from starlette.datastructures import Headers
from starlette.responses import JSONResponse


class LocalAiBoundary:
    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        if scope["type"] != "http" or not scope["path"].startswith("/api/v1/ai/"):
            return await self.app(scope, receive, send)
        headers = Headers(scope=scope)
        local = {"localhost", "127.0.0.1", "::1"}
        try:
            host = urlsplit("//" + headers.get("host", "")).hostname
            origin = headers.get("origin")
            allowed = host in local and (not origin or urlsplit(origin).hostname in local)
        except ValueError:
            allowed = False
        async def reject(status, message):
            await JSONResponse({"detail": message}, status_code=status, headers={"Cache-Control": "no-store"})(scope, receive, send)
        if not allowed:
            return await reject(403, "Local AI is available from loopback addresses only.")
        if scope["method"] == "POST" and scope["path"].rstrip("/") == "/api/v1/ai/jobs":
            if headers.get("content-type", "").split(";")[0].strip() != "application/json":
                return await reject(415, "Send a JSON job.")
            body = bytearray()
            while True:
                message = await receive()
                if message["type"] == "http.disconnect":
                    return
                part = message.get("body", b"")
                if len(body) + len(part) > 131072:
                    return await reject(413, "This AI request is too large.")
                body.extend(part)
                if not message.get("more_body"):
                    break
            upstream = receive
            async def replay():
                nonlocal body
                if body is not None:
                    data, body = bytes(body), None
                    return {"type": "http.request", "body": data, "more_body": False}
                return await upstream()
            receive = replay
        async def no_store(message):
            if message["type"] == "http.response.start":
                message["headers"] = [*message["headers"], (b"cache-control", b"no-store")]
            await send(message)
        await self.app(scope, receive, no_store)
