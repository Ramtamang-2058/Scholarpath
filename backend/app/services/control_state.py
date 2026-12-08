import json
from typing import Any

from sqlalchemy.orm import Session

from app.core.config import settings
from app.core.security import hash_password
from app.models.entities import ActionItem, ActivityLog, SystemControl, User


def get_or_create_controls(db: Session) -> SystemControl:
    """Return the singleton global control row, initializing defaults if needed."""
    ctrl = db.query(SystemControl).filter(SystemControl.id == 1).first()
    if ctrl:
        return ctrl
    ctrl = SystemControl(id=1)
    db.add(ctrl)
    db.commit()
    db.refresh(ctrl)
    return ctrl


def log_activity(
    db: Session,
    *,
    actor_email: str,
    actor_role: str = "user",
    category: str = "system",
    action: str,
    target_type: str = "",
    target_id: str | int = "",
    detail: dict[str, Any] | None = None,
    port: int = 8000,
) -> ActivityLog:
    """Persist an auditable system or user activity entry."""
    entry = ActivityLog(
        actor_email=actor_email,
        actor_role=actor_role,
        category=category,
        action=action,
        target_type=target_type,
        target_id=str(target_id) if target_id != "" else "",
        detail_json=json.dumps(detail or {}),
        port=port,
    )
    db.add(entry)
    db.commit()
    db.refresh(entry)
    return entry


def ensure_admin_bootstrap(db: Session) -> User:
    """Ensure the configured master admin user and starter action items exist."""
    email = settings.admin_email.strip().lower()
    admin = db.query(User).filter(User.email == email).first()
    if not admin:
        admin = User(
            email=email,
            name="Paperwise Master Admin",
            password_hash=hash_password(settings.admin_password),
            plan="institutional",
            is_active=True,
            is_admin=True,
        )
        db.add(admin)
        db.commit()
        db.refresh(admin)
    elif not admin.is_admin:
        admin.is_admin = True
        admin.is_active = True
        db.commit()
        db.refresh(admin)

    get_or_create_controls(db)

    if db.query(ActionItem).count() == 0:
        starter = [
            ActionItem(
                title="Verify university .docx template fidelity on pilot theses",
                description="Review custom margin and heading hierarchy across uploaded university templates.",
                category="quality",
                priority="high",
                status="in_progress",
                assignee="Athena QA",
                due_note="This week",
                created_by=email,
            ),
            ActionItem(
                title="Monitor Selective Context Bus token savings across active rooms",
                description="Confirm >70% average token reduction across Athena 5-agent runs.",
                category="operations",
                priority="medium",
                status="todo",
                assignee="System Admin",
                due_note="Ongoing",
                created_by=email,
            ),
        ]
        db.add_all(starter)
        db.commit()
    return admin
