from pathlib import Path

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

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
