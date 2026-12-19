"""Single-process, loopback-only server for the compiled desktop web app."""
from pathlib import Path

from starlette.middleware.trustedhost import TrustedHostMiddleware
from starlette.staticfiles import StaticFiles
from starlette.exceptions import HTTPException
from starlette.responses import FileResponse

from backend.main import app

DIST = Path(__file__).resolve().parents[1] / "frontend" / "dist"


class BrowserApp(StaticFiles):
    async def get_response(self, path, scope):
        try:
            return await super().get_response(path, scope)
        except HTTPException as exc:
            if exc.status_code != 404 or path.replace(chr(92), "/").startswith("api/") or Path(path).suffix:
                raise
            return FileResponse(DIST / "index.html", headers={"Cache-Control": "no-store"})


app.add_middleware(TrustedHostMiddleware, allowed_hosts=["localhost", "127.0.0.1"])


@app.middleware("http")
async def browser_headers(request, call_next):
    response = await call_next(request)
    response.headers.update({
        "Cross-Origin-Opener-Policy": "same-origin",
        "Cross-Origin-Embedder-Policy": "require-corp",
        "Cross-Origin-Resource-Policy": "same-origin",
        "X-Content-Type-Options": "nosniff",
        "Referrer-Policy": "no-referrer",
        "X-Frame-Options": "DENY",
        "Permissions-Policy": "camera=(), microphone=(), geolocation=()",
    })
    path = request.url.path
    if path.endswith(".mjs") or path.endswith(".js"):
        response.headers["Content-Type"] = "text/javascript"
    elif path.endswith(".wasm"):
        response.headers["Content-Type"] = "application/wasm"
    policy = ("default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self' 'unsafe-inline'; "
              "connect-src 'self' blob: data:; worker-src 'self' blob:; img-src 'self' blob: data:; "
              "object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'self'")
    if path.startswith("/office-engine/"):
        policy = "default-src 'none'; script-src 'self' 'unsafe-eval'; worker-src 'self' blob:; connect-src 'self'"
    response.headers["Content-Security-Policy"] = policy
    return response


app.mount("/", BrowserApp(directory=DIST, html=True))
