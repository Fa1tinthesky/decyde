from pathlib import Path
from fastapi import FastAPI, Request
from fastapi.staticfiles import StaticFiles
from fastapi.templating import Jinja2Templates

from routers import ais, cables, buoys, coverage, vessels



BASE_DIR = Path(__file__).resolve().parent

app = FastAPI()

app.include_router(ais.router)
app.include_router(cables.router)
app.include_router(buoys.router)
app.include_router(coverage.router)
app.include_router(vessels.router)

app.mount(
    "/static",
    StaticFiles(directory=str(BASE_DIR / "static")),
    name="static"
)

templates = Jinja2Templates(
    directory=str(BASE_DIR / "templates")
)

@app.get("/")
async def home(request: Request):
    return templates.TemplateResponse(
        request=request,
        name="index.html",
        context={}
    )