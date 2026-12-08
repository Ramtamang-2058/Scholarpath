from pathlib import Path

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, RedirectResponse
from fastapi.staticfiles import StaticFiles

from app.api.admin import router as admin_router
from app.core.config import settings
from app.db.session import SessionLocal, ensure_schema
from app.services.control_state import ensure_admin_bootstrap

Path(settings.upload_dir).mkdir(parents=True, exist_ok=True)
ensure_schema()

with SessionLocal() as db:
    ensure_admin_bootstrap(db)

app = FastAPI(title="Paperwise Master Control API")
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(admin_router)


@app.get("/admin-api/health")
def admin_health():
    return {
        "ok": True,
        "service": "paperwise-master-control",
        "port": settings.admin_port,
        "env": settings.environment,
    }


_REPO_ROOT = Path(__file__).resolve().parents[2]
_DIST_ADMIN = _REPO_ROOT / "frontend" / "dist-admin"
_DIST_ASSETS = _DIST_ADMIN / "assets"
_DIST_INDEX = _DIST_ADMIN / "admin.html"
_FAVICON = _REPO_ROOT / "frontend" / "public" / "favicon.svg"

if _DIST_ASSETS.exists():
    app.mount("/assets", StaticFiles(directory=str(_DIST_ASSETS)), name="admin-assets")


@app.get("/favicon.svg", include_in_schema=False)
def admin_favicon():
    if _FAVICON.exists():
        return FileResponse(str(_FAVICON), media_type="image/svg+xml")
    return RedirectResponse(url=f"http://127.0.0.1:{settings.admin_ui_port}/favicon.svg")


@app.get("/", include_in_schema=False)
@app.get("/admin", include_in_schema=False)
@app.get("/admin/", include_in_schema=False)
def admin_ui_entry():
    if _DIST_INDEX.exists():
        return FileResponse(str(_DIST_INDEX), media_type="text/html")
    return RedirectResponse(url=f"http://127.0.0.1:{settings.admin_ui_port}/admin")
