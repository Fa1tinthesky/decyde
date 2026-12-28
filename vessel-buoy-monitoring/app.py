"""One server for the whole demo: the replay page (graphics/), its Live tab API, and the legacy monitor.

Run from this folder:  uvicorn app:app --host 127.0.0.1 --port 8000
Keep 127.0.0.1: graphics/att-config.js holds the Verhaert token, and port 8000 is the origin Verhaert's CORS allows.
"""
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI, Request
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.middleware.trustedhost import TrustedHostMiddleware
from fastapi.staticfiles import StaticFiles
from fastapi.templating import Jinja2Templates

from routers import ais, buoys, cables, coverage, live, vessels

BASE_DIR = Path(__file__).resolve().parent
GRAPHICS_DIR = BASE_DIR.parent / "graphics"


@asynccontextmanager
async def lifespan(app):
    ais.start_listener()  # collect ships from startup, so the Live tab has data the moment it opens
    yield


app = FastAPI(lifespan=lifespan)
app.add_middleware(GZipMiddleware, minimum_size=1000)
# Another site can point its own name at 127.0.0.1 and then read our answers (DNS rebinding).
app.add_middleware(TrustedHostMiddleware, allowed_hosts=["127.0.0.1", "localhost"])


@app.middleware("http")
async def revalidate(request, call_next):
    """Browsers must re-check files (cheap 304 via ETag), so an edit or git pull shows up on reload."""
    response = await call_next(request)
    response.headers.setdefault("Cache-Control", "no-cache")
    # Without this, any website could load att-config.js as a script and read the device token.
    response.headers["Cross-Origin-Resource-Policy"] = "same-origin"
    return response

for r in (ais, cables, buoys, coverage, vessels, live):
    app.include_router(r.router)

app.mount("/static", StaticFiles(directory=str(BASE_DIR / "static")), name="static")
templates = Jinja2Templates(directory=str(BASE_DIR / "templates"))


@app.get("/legacy")
async def legacy(request: Request):
    """The original monitor UI (light map, raw GeoJSON layers)."""
    return templates.TemplateResponse(request=request, name="index.html", context={})


# Last, so the API routes above win: everything else is the replay page and its assets.
app.mount("/", StaticFiles(directory=str(GRAPHICS_DIR), html=True), name="graphics")
