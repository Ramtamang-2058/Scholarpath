from pathlib import Path

from fastapi import Depends, FastAPI
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy.orm import Session

from app.api.auth import router as auth_router
from app.api.projects import router as projects_router
from app.api.public_surveys import router as public_surveys_router
from app.core.config import settings
from app.db.session import ensure_schema, get_db
from app.services.control_state import get_or_create_controls

Path(settings.upload_dir).mkdir(parents=True, exist_ok=True)
ensure_schema()

app = FastAPI(title="Paperwise API")
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth_router, prefix="/api")
app.include_router(projects_router, prefix="/api")
app.include_router(public_surveys_router, prefix="/api")


@app.get("/api/health")
def health():
    return {"ok": True, "service": "paperwise", "env": settings.environment}


@app.get("/api/system/status")
def system_status(db: Session = Depends(get_db)):
    ctrl = get_or_create_controls(db)
    return {
        "ok": True,
        "allow_registration": ctrl.allow_registration,
        "maintenance_mode": ctrl.maintenance_mode,
        "maintenance_message": ctrl.maintenance_message,
        "default_plan": ctrl.default_plan,
        "ai_mode_override": ctrl.ai_mode_override,
        "announcement_banner": ctrl.announcement_banner,
    }
