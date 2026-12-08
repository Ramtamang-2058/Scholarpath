import json
from pathlib import Path

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import func
from sqlalchemy.orm import Session

from app.api.deps import get_admin_user
from app.api.projects import _figure_out, _file_out, _loads, _project_out, _ref_out
from app.core.config import settings
from app.core.security import create_access_token, hash_password, verify_password
from app.db.session import get_db
from app.models.entities import (
    ActionItem,
    ActivityLog,
    Figure,
    Project,
    Reference,
    Section,
    SourceFile,
    User,
)
from app.schemas.admin import (
    ActionItemCreate,
    ActionItemUpdate,
    AdminLoginIn,
    AdminProjectUpdate,
    AdminUserUpdate,
    SystemControlOut,
    SystemControlUpdate,
)
from app.schemas.auth import TokenOut, UserOut
from app.services.agents import build_selective_context_bus, run_multi_agent_pipeline
from app.services.control_state import ensure_admin_bootstrap, get_or_create_controls, log_activity

router = APIRouter(prefix="/admin-api", tags=["admin"])

VALID_STATUS = {"todo", "in_progress", "blocked", "done"}
VALID_PRIORITY = {"low", "medium", "high", "critical"}
VALID_PLANS = {"free", "pro", "institutional"}


def _safe_json(raw: str | None, default):
    if not raw:
        return default
    try:
        return json.loads(raw)
    except Exception:
        return default


def _serialize_action_item(item: ActionItem, proj_map: dict[int, str], user_map: dict[int, str]) -> dict:
    return {
        "id": item.id,
        "title": item.title,
        "description": item.description,
        "category": item.category,
        "priority": item.priority,
        "status": item.status,
        "assignee": item.assignee,
        "project_id": item.project_id,
        "project_title": proj_map.get(item.project_id) if item.project_id else None,
        "user_id": item.user_id,
        "user_email": user_map.get(item.user_id) if item.user_id else None,
        "due_note": item.due_note,
        "created_by": item.created_by,
        "created_at": item.created_at,
        "updated_at": item.updated_at,
    }


def _storage_stats() -> tuple[int, int]:
    up_dir = Path(settings.upload_dir)
    if not up_dir.exists():
        return 0, 0
    total_bytes = 0
    file_count = 0
    for p in up_dir.rglob("*"):
        if p.is_file():
            file_count += 1
            total_bytes += p.stat().st_size
    return file_count, total_bytes


@router.post("/auth/login", response_model=TokenOut)
def admin_login(payload: AdminLoginIn, db: Session = Depends(get_db)):
    admin_seed = ensure_admin_bootstrap(db)
    if payload.master_key.strip():
        if payload.master_key.strip() != settings.admin_master_key:
            raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid master key")
        email_cand = payload.email.strip().lower()
        target = (
            db.query(User).filter(User.email == email_cand, User.is_admin.is_(True), User.is_active.is_(True)).first()
            if email_cand
            else None
        ) or admin_seed
        if not target or not target.is_active:
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Admin account unavailable")
        log_activity(
            db,
            actor_email=target.email,
            actor_role="admin",
            category="admin",
            action="admin.master_key_login",
            port=settings.admin_port,
        )
        return TokenOut(access_token=create_access_token(target.email, role="admin"))

    email = payload.email.strip().lower()
    user = db.query(User).filter(User.email == email).first()
    dev_default_ok = (
        settings.environment == "dev"
        and email == settings.admin_email.strip().lower()
        and payload.password == settings.admin_password
    )
    if dev_default_ok and user:
        user.is_admin = True
        user.is_active = True
        if not verify_password(payload.password, user.password_hash):
            user.password_hash = hash_password(payload.password)
            db.commit()
    elif not user or not verify_password(payload.password, user.password_hash):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid admin credentials")
    if not user.is_admin or not user.is_active:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Master Admin role required")

    log_activity(
        db,
        actor_email=user.email,
        actor_role="admin",
        category="admin",
        action="admin.login",
        port=settings.admin_port,
    )
    return TokenOut(access_token=create_access_token(user.email, role="admin"))


@router.get("/auth/me", response_model=UserOut)
def admin_me(admin: User = Depends(get_admin_user)):
    return admin


@router.get("/overview")
def admin_overview(_admin: User = Depends(get_admin_user), db: Session = Depends(get_db)):
    ctrl = get_or_create_controls(db)
    total_users = db.query(User).count()
    active_users = db.query(User).filter(User.is_active.is_(True)).count()
    total_projects = db.query(Project).count()
    proposal_count = db.query(Project).filter(Project.doc_type == "proposal").count()
    total_words = db.query(func.coalesce(func.sum(Section.word_count), 0)).scalar() or 0
    active_files = db.query(SourceFile).filter(SourceFile.status != "trash").count()
    total_figures = db.query(Figure).count()
    total_refs = db.query(Reference).count()
    open_actions = db.query(ActionItem).filter(ActionItem.status != "done").count()
    blocked_actions = db.query(ActionItem).filter(ActionItem.status == "blocked").count()
    upload_files, upload_bytes = _storage_stats()

    return {
        "counts": {
            "users": total_users,
            "active_users": active_users,
            "suspended_users": max(0, total_users - active_users),
            "projects": total_projects,
            "proposals": proposal_count,
            "full_studies": max(0, total_projects - proposal_count),
            "words": int(total_words),
            "source_files": active_files,
            "figures": total_figures,
            "references": total_refs,
            "open_action_items": open_actions,
            "blocked_action_items": blocked_actions,
            "disk_files": upload_files,
            "disk_kb": round(upload_bytes / 1024, 1),
        },
        "runtime": {
            "environment": settings.environment,
            "main_api_port": settings.main_port,
            "admin_api_port": settings.admin_port,
            "admin_ui_port": settings.admin_ui_port,
            "ai_provider_configured": bool(settings.openai_api_key.strip()),
            "ai_model": settings.ai_model,
        },
        "controls": SystemControlOut.model_validate(ctrl).model_dump(),
    }


@router.get("/controls", response_model=SystemControlOut)
def get_controls(_admin: User = Depends(get_admin_user), db: Session = Depends(get_db)):
    return get_or_create_controls(db)


@router.patch("/controls", response_model=SystemControlOut)
def update_controls(
    payload: SystemControlUpdate,
    admin: User = Depends(get_admin_user),
    db: Session = Depends(get_db),
):
    ctrl = get_or_create_controls(db)
    changes: dict = {}
    if payload.allow_registration is not None:
        ctrl.allow_registration = payload.allow_registration
        changes["allow_registration"] = payload.allow_registration
    if payload.maintenance_mode is not None:
        ctrl.maintenance_mode = payload.maintenance_mode
        changes["maintenance_mode"] = payload.maintenance_mode
    if payload.maintenance_message is not None:
        ctrl.maintenance_message = payload.maintenance_message.strip()
    if payload.default_plan is not None and payload.default_plan in VALID_PLANS:
        ctrl.default_plan = payload.default_plan
        changes["default_plan"] = payload.default_plan
    if payload.ai_mode_override is not None and payload.ai_mode_override in {"auto", "openai", "deterministic_local"}:
        ctrl.ai_mode_override = payload.ai_mode_override
        changes["ai_mode_override"] = payload.ai_mode_override
    if payload.announcement_banner is not None:
        ctrl.announcement_banner = payload.announcement_banner.strip()
        changes["announcement_banner"] = ctrl.announcement_banner

    db.commit()
    db.refresh(ctrl)
    log_activity(
        db,
        actor_email=admin.email,
        actor_role="admin",
        category="admin",
        action="system.controls_updated",
        target_type="system",
        target_id="1",
        detail=changes,
        port=settings.admin_port,
    )
    return ctrl


@router.get("/users")
def list_users(
    q: str = Query(default=""),
    _admin: User = Depends(get_admin_user),
    db: Session = Depends(get_db),
):
    users = db.query(User).order_by(User.created_at.desc()).all()
    proj_counts = dict(
        db.query(Project.owner_id, func.count(Project.id)).group_by(Project.owner_id).all()
    )
    query = q.strip().lower()
    rows = []
    for u in users:
        if query and query not in u.email.lower() and query not in u.name.lower():
            continue
        rows.append({
            "id": u.id,
            "email": u.email,
            "name": u.name,
            "plan": u.plan,
            "is_active": u.is_active,
            "is_admin": u.is_admin,
            "projects_count": proj_counts.get(u.id, 0),
            "created_at": u.created_at,
        })
    return rows


@router.patch("/users/{user_id}")
def update_user(
    user_id: int,
    payload: AdminUserUpdate,
    admin: User = Depends(get_admin_user),
    db: Session = Depends(get_db),
):
    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")
    if user.id == admin.id and payload.is_active is False:
        raise HTTPException(status_code=400, detail="Cannot suspend your own active admin account")
    if user.id == admin.id and payload.is_admin is False:
        raise HTTPException(status_code=400, detail="Cannot remove your own admin role")

    changes: dict = {}
    if payload.name is not None:
        user.name = payload.name.strip()
        changes["name"] = user.name
    if payload.plan is not None and payload.plan in VALID_PLANS:
        user.plan = payload.plan
        changes["plan"] = payload.plan
    if payload.is_active is not None:
        user.is_active = payload.is_active
        changes["is_active"] = payload.is_active
    if payload.is_admin is not None:
        user.is_admin = payload.is_admin
        changes["is_admin"] = payload.is_admin
    if payload.reset_password:
        if len(payload.reset_password) < 8:
            raise HTTPException(status_code=400, detail="Reset password must be at least 8 characters")
        user.password_hash = hash_password(payload.reset_password)
        changes["password_reset"] = True

    db.commit()
    db.refresh(user)
    log_activity(
        db,
        actor_email=admin.email,
        actor_role="admin",
        category="admin",
        action="user.updated_by_admin",
        target_type="user",
        target_id=user.id,
        detail={"target_email": user.email, **changes},
        port=settings.admin_port,
    )
    return {
        "id": user.id,
        "email": user.email,
        "name": user.name,
        "plan": user.plan,
        "is_active": user.is_active,
        "is_admin": user.is_admin,
    }


@router.delete("/users/{user_id}")
def delete_user(
    user_id: int,
    admin: User = Depends(get_admin_user),
    db: Session = Depends(get_db),
):
    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found")
    if user.id == admin.id:
        raise HTTPException(status_code=400, detail="Cannot delete your own admin account")
    target_email = user.email
    db.delete(user)
    db.commit()
    log_activity(
        db,
        actor_email=admin.email,
        actor_role="admin",
        category="admin",
        action="user.deleted_by_admin",
        target_type="user",
        target_id=user_id,
        detail={"target_email": target_email},
        port=settings.admin_port,
    )
    return {"ok": True}


@router.get("/projects")
def list_all_projects(
    q: str = Query(default=""),
    _admin: User = Depends(get_admin_user),
    db: Session = Depends(get_db),
):
    projects = db.query(Project).order_by(Project.updated_at.desc()).all()
    users = {u.id: u for u in db.query(User).all()}
    word_counts = dict(
        db.query(Section.project_id, func.coalesce(func.sum(Section.word_count), 0)).group_by(Section.project_id).all()
    )
    file_counts = dict(
        db.query(SourceFile.project_id, func.count(SourceFile.id)).filter(SourceFile.status != "trash").group_by(SourceFile.project_id).all()
    )
    fig_counts = dict(db.query(Figure.project_id, func.count(Figure.id)).group_by(Figure.project_id).all())
    ref_counts = dict(db.query(Reference.project_id, func.count(Reference.id)).group_by(Reference.project_id).all())

    query = q.strip().lower()
    out = []
    for p in projects:
        owner = users.get(p.owner_id)
        owner_email = owner.email if owner else "unknown"
        if query and query not in p.title.lower() and query not in p.topic.lower() and query not in owner_email.lower():
            continue
        cmap = _safe_json(p.concept_map_json, {"nodes": [], "edges": []})
        out.append({
            "id": p.id,
            "title": p.title,
            "topic": p.topic,
            "doc_type": p.doc_type,
            "method": p.method,
            "stage": p.stage,
            "owner_id": p.owner_id,
            "owner_email": owner_email,
            "owner_name": owner.name if owner else "",
            "word_count": int(word_counts.get(p.id, 0)),
            "files_count": int(file_counts.get(p.id, 0)),
            "figures_count": int(fig_counts.get(p.id, 0)),
            "references_count": int(ref_counts.get(p.id, 0)),
            "concept_nodes_count": len(cmap.get("nodes", [])),
            "created_at": p.created_at,
            "updated_at": p.updated_at,
        })
    return out


@router.get("/projects/{project_id}")
def get_project_control_detail(
    project_id: int,
    _admin: User = Depends(get_admin_user),
    db: Session = Depends(get_db),
):
    proj = db.query(Project).filter(Project.id == project_id).first()
    if not proj:
        raise HTTPException(status_code=404, detail="Project not found")
    bus = build_selective_context_bus(
        project=_project_out(proj),
        sections=[{"key": s.key, "title": s.title, "text_plain": s.text_plain, "word_count": s.word_count} for s in proj.sections],
        files=[_file_out(f) for f in proj.files],
        figures=[_figure_out(f) for f in proj.figures],
        references=[_ref_out(r) for r in proj.references],
    )
    return {
        "project": {
            "id": proj.id,
            "title": proj.title,
            "topic": proj.topic,
            "doc_type": proj.doc_type,
            "method": proj.method,
            "stage": proj.stage,
            "owner_email": proj.owner.email if proj.owner else "unknown",
        },
        "sections": [
            {"key": s.key, "title": s.title, "word_count": s.word_count, "updated_at": s.updated_at}
            for s in proj.sections
        ],
        "context_bus": bus,
    }


@router.patch("/projects/{project_id}")
def update_project_by_admin(
    project_id: int,
    payload: AdminProjectUpdate,
    admin: User = Depends(get_admin_user),
    db: Session = Depends(get_db),
):
    proj = db.query(Project).filter(Project.id == project_id).first()
    if not proj:
        raise HTTPException(status_code=404, detail="Project not found")
    changes: dict = {}
    if payload.stage is not None:
        proj.stage = payload.stage.strip()
        changes["stage"] = proj.stage
    if payload.doc_type is not None:
        proj.doc_type = payload.doc_type.strip()
        changes["doc_type"] = proj.doc_type
    if payload.method is not None:
        proj.method = payload.method.strip()
        changes["method"] = proj.method
    if payload.title is not None and payload.title.strip():
        proj.title = payload.title.strip()
        changes["title"] = proj.title
    db.commit()
    db.refresh(proj)
    log_activity(
        db,
        actor_email=admin.email,
        actor_role="admin",
        category="admin",
        action="project.updated_by_admin",
        target_type="project",
        target_id=proj.id,
        detail=changes,
        port=settings.admin_port,
    )
    return {"id": proj.id, "title": proj.title, "stage": proj.stage, "doc_type": proj.doc_type, "method": proj.method}


@router.post("/projects/{project_id}/agents/run")
def admin_run_project_agents(
    project_id: int,
    target_section: str = Query(default="intro"),
    admin: User = Depends(get_admin_user),
    db: Session = Depends(get_db),
):
    proj = db.query(Project).filter(Project.id == project_id).first()
    if not proj:
        raise HTTPException(status_code=404, detail="Project not found")
    files_with_lines = [
        {
            **_file_out(f),
            "lines": _loads(f.lines_json, []),
            "excerpt": f.extracted_text[:2000],
        }
        for f in proj.files
    ]
    result = run_multi_agent_pipeline(
        project=_project_out(proj),
        sections=[{"key": s.key, "title": s.title, "text_plain": s.text_plain, "word_count": s.word_count} for s in proj.sections],
        files_with_lines=files_with_lines,
        figures=[_figure_out(f) for f in proj.figures],
        references=[_ref_out(r) for r in proj.references],
        target_section=target_section,
    )
    log_activity(
        db,
        actor_email=admin.email,
        actor_role="admin",
        category="agent",
        action="admin.athena_pipeline_run",
        target_type="project",
        target_id=proj.id,
        detail={"target_section": target_section, "token_savings_pct": result["context_bus"].get("token_savings_pct", 0)},
        port=settings.admin_port,
    )
    return result


@router.delete("/projects/{project_id}")
def admin_delete_project(
    project_id: int,
    admin: User = Depends(get_admin_user),
    db: Session = Depends(get_db),
):
    proj = db.query(Project).filter(Project.id == project_id).first()
    if not proj:
        raise HTTPException(status_code=404, detail="Project not found")
    title = proj.title
    db.delete(proj)
    db.commit()
    log_activity(
        db,
        actor_email=admin.email,
        actor_role="admin",
        category="admin",
        action="project.deleted_by_admin",
        target_type="project",
        target_id=project_id,
        detail={"title": title},
        port=settings.admin_port,
    )
    return {"ok": True}


@router.get("/action-items")
def list_action_items(
    status_filter: str = Query(default="all", alias="status"),
    priority: str = Query(default="all"),
    q: str = Query(default=""),
    _admin: User = Depends(get_admin_user),
    db: Session = Depends(get_db),
):
    items = db.query(ActionItem).order_by(ActionItem.updated_at.desc(), ActionItem.id.desc()).all()
    proj_map = dict(db.query(Project.id, Project.title).all())
    user_map = dict(db.query(User.id, User.email).all())
    query = q.strip().lower()
    out = []
    for item in items:
        if status_filter != "all" and item.status != status_filter:
            continue
        if priority != "all" and item.priority != priority:
            continue
        if query and query not in item.title.lower() and query not in item.description.lower() and query not in item.assignee.lower():
            continue
        out.append(_serialize_action_item(item, proj_map, user_map))
    return out


@router.post("/action-items")
def create_action_item(
    payload: ActionItemCreate,
    admin: User = Depends(get_admin_user),
    db: Session = Depends(get_db),
):
    title = payload.title.strip()
    if not title:
        raise HTTPException(status_code=400, detail="Action item title is required")
    st = payload.status if payload.status in VALID_STATUS else "todo"
    pr = payload.priority if payload.priority in VALID_PRIORITY else "medium"
    item = ActionItem(
        title=title,
        description=payload.description.strip(),
        category=payload.category.strip() or "operations",
        priority=pr,
        status=st,
        assignee=payload.assignee.strip() or "Admin",
        project_id=payload.project_id,
        user_id=payload.user_id,
        due_note=payload.due_note.strip(),
        created_by=admin.email,
    )
    db.add(item)
    db.commit()
    db.refresh(item)
    log_activity(
        db,
        actor_email=admin.email,
        actor_role="admin",
        category="action_item",
        action="action_item.created",
        target_type="action_item",
        target_id=item.id,
        detail={"title": item.title, "priority": item.priority, "status": item.status},
        port=settings.admin_port,
    )
    proj_map = dict(db.query(Project.id, Project.title).all())
    user_map = dict(db.query(User.id, User.email).all())
    return _serialize_action_item(item, proj_map, user_map)


@router.patch("/action-items/{item_id}")
def update_action_item(
    item_id: int,
    payload: ActionItemUpdate,
    admin: User = Depends(get_admin_user),
    db: Session = Depends(get_db),
):
    item = db.query(ActionItem).filter(ActionItem.id == item_id).first()
    if not item:
        raise HTTPException(status_code=404, detail="Action item not found")
    changes: dict = {}
    if payload.title is not None and payload.title.strip():
        item.title = payload.title.strip()
        changes["title"] = item.title
    if payload.description is not None:
        item.description = payload.description.strip()
    if payload.category is not None and payload.category.strip():
        item.category = payload.category.strip()
    if payload.priority is not None and payload.priority in VALID_PRIORITY:
        item.priority = payload.priority
        changes["priority"] = item.priority
    if payload.status is not None and payload.status in VALID_STATUS:
        item.status = payload.status
        changes["status"] = item.status
    if payload.assignee is not None:
        item.assignee = payload.assignee.strip()
        changes["assignee"] = item.assignee
    if payload.project_id is not None:
        item.project_id = payload.project_id if payload.project_id > 0 else None
    if payload.user_id is not None:
        item.user_id = payload.user_id if payload.user_id > 0 else None
    if payload.due_note is not None:
        item.due_note = payload.due_note.strip()

    db.commit()
    db.refresh(item)
    log_activity(
        db,
        actor_email=admin.email,
        actor_role="admin",
        category="action_item",
        action="action_item.updated",
        target_type="action_item",
        target_id=item.id,
        detail=changes,
        port=settings.admin_port,
    )
    proj_map = dict(db.query(Project.id, Project.title).all())
    user_map = dict(db.query(User.id, User.email).all())
    return _serialize_action_item(item, proj_map, user_map)


@router.delete("/action-items/{item_id}")
def delete_action_item(
    item_id: int,
    admin: User = Depends(get_admin_user),
    db: Session = Depends(get_db),
):
    item = db.query(ActionItem).filter(ActionItem.id == item_id).first()
    if not item:
        raise HTTPException(status_code=404, detail="Action item not found")
    title = item.title
    db.delete(item)
    db.commit()
    log_activity(
        db,
        actor_email=admin.email,
        actor_role="admin",
        category="action_item",
        action="action_item.deleted",
        target_type="action_item",
        target_id=item_id,
        detail={"title": title},
        port=settings.admin_port,
    )
    return {"ok": True}


@router.get("/logs")
def list_activity_logs(
    category: str = Query(default="all"),
    q: str = Query(default=""),
    limit: int = Query(default=100, ge=1, le=500),
    _admin: User = Depends(get_admin_user),
    db: Session = Depends(get_db),
):
    rows = db.query(ActivityLog).order_by(ActivityLog.created_at.desc(), ActivityLog.id.desc()).limit(limit).all()
    query = q.strip().lower()
    out = []
    for row in rows:
        if category != "all" and row.category != category:
            continue
        if query and query not in row.action.lower() and query not in row.actor_email.lower() and query not in row.detail_json.lower():
            continue
        out.append({
            "id": row.id,
            "actor_email": row.actor_email,
            "actor_role": row.actor_role,
            "category": row.category,
            "action": row.action,
            "target_type": row.target_type,
            "target_id": row.target_id,
            "detail": _safe_json(row.detail_json, {}),
            "port": row.port,
            "created_at": row.created_at,
        })
    return out
