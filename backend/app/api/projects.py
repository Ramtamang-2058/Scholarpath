import json
import os
from pathlib import Path

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile
from fastapi.responses import FileResponse, PlainTextResponse
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.core.config import settings
from app.db.session import get_db
from app.models.entities import Figure, Project, Section, SourceFile, User, Version
from app.schemas.project import FigureIn, ProjectCreate, ProjectOut, SectionUpsert, VersionCreate
from app.services.ai import generate_guidance

router = APIRouter(prefix="/projects", tags=["projects"])


def _owned_project(project_id: int, db: Session, user: User) -> Project:
    project = db.get(Project, project_id)
    if not project or project.owner_id != user.id:
        raise HTTPException(status_code=404, detail="Project not found")
    return project


def _project_out(project: Project) -> dict:
    return {
        "id": project.id,
        "title": project.title,
        "doc_type": project.doc_type,
        "method": project.method,
        "template_json": json.loads(project.template_json or "{}"),
        "created_at": project.created_at,
        "updated_at": project.updated_at,
    }


@router.post("", response_model=ProjectOut)
def create_project(payload: ProjectCreate, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    project = Project(
        owner_id=user.id,
        title=payload.title.strip() or "Untitled project",
        doc_type=payload.doc_type,
        method=payload.method,
        template_json=json.dumps(payload.template_json),
    )
    db.add(project)
    db.commit()
    db.refresh(project)
    return _project_out(project)


@router.get("", response_model=list[ProjectOut])
def list_projects(db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    projects = db.query(Project).filter(Project.owner_id == user.id).order_by(Project.updated_at.desc()).all()
    return [_project_out(p) for p in projects]


@router.get("/{project_id}")
def get_project(project_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    project = _owned_project(project_id, db, user)
    sections = db.query(Section).filter(Section.project_id == project_id).all()
    versions = db.query(Version).filter(Version.project_id == project_id).order_by(Version.created_at.desc()).limit(50).all()
    files = db.query(SourceFile).filter(SourceFile.project_id == project_id).order_by(SourceFile.created_at.desc()).all()
    figures = db.query(Figure).filter(Figure.project_id == project_id).order_by(Figure.order.asc(), Figure.id.asc()).all()
    return {
        "project": _project_out(project),
        "sections": [{"key": s.key, "title": s.title, "content_json": json.loads(s.content_json or "{}"), "text_plain": s.text_plain, "word_count": s.word_count, "updated_at": s.updated_at} for s in sections],
        "versions": [{"id": v.id, "label": v.label, "auto": v.auto, "snapshot_json": json.loads(v.snapshot_json), "created_at": v.created_at} for v in versions],
        "files": [{"id": f.id, "filename": f.filename, "mime": f.mime, "section_hint": f.section_hint, "created_at": f.created_at} for f in files],
        "figures": [{"id": f.id, "kind": f.kind, "section_key": f.section_key, "caption": f.caption, "data_json": json.loads(f.data_json or "{}"), "order": f.order} for f in figures],
    }


@router.put("/{project_id}/sections/{key}")
def upsert_section(project_id: int, key: str, payload: SectionUpsert, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    _owned_project(project_id, db, user)
    section = db.query(Section).filter(Section.project_id == project_id, Section.key == key).first()
    if not section:
        section = Section(project_id=project_id, key=key, title=payload.title)
        db.add(section)
    section.title = payload.title
    section.content_json = json.dumps(payload.content_json)
    section.text_plain = payload.text_plain
    section.word_count = payload.word_count
    db.commit()
    return {"ok": True}


@router.post("/{project_id}/versions")
def create_version(project_id: int, payload: VersionCreate, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    _owned_project(project_id, db, user)
    v = Version(project_id=project_id, label=payload.label, auto=payload.auto, snapshot_json=json.dumps(payload.snapshot_json))
    db.add(v)
    db.commit()
    return {"ok": True, "id": v.id}


@router.post("/{project_id}/files")
async def upload_file(project_id: int, file: UploadFile = File(...), section_hint: str = "general", db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    _owned_project(project_id, db, user)
    root = Path(settings.upload_dir) / str(project_id)
    root.mkdir(parents=True, exist_ok=True)
    safe = Path(file.filename or "upload").name.replace("/", "_")
    dest = root / f"{int(os.times().elapsed * 1000)}_{safe}"
    content = await file.read()
    dest.write_bytes(content)
    extracted = content[:20000].decode(errors="ignore") if (file.content_type or "").startswith("text") else ""
    row = SourceFile(project_id=project_id, filename=safe, storage_path=str(dest), mime=file.content_type or "application/octet-stream", section_hint=section_hint, extracted_text=extracted)
    db.add(row)
    db.commit()
    db.refresh(row)
    return {"id": row.id, "filename": row.filename, "mime": row.mime, "section_hint": row.section_hint}


@router.get("/{project_id}/files")
def list_files(project_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    _owned_project(project_id, db, user)
    files = db.query(SourceFile).filter(SourceFile.project_id == project_id).order_by(SourceFile.created_at.desc()).all()
    return [{"id": f.id, "filename": f.filename, "mime": f.mime, "section_hint": f.section_hint, "created_at": f.created_at} for f in files]


@router.delete("/{project_id}/files/{file_id}")
def delete_file(project_id: int, file_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    _owned_project(project_id, db, user)
    row = db.query(SourceFile).filter(SourceFile.project_id == project_id, SourceFile.id == file_id).first()
    if not row:
        raise HTTPException(status_code=404, detail="File not found")
    try:
        Path(row.storage_path).unlink(missing_ok=True)
    except Exception:
        pass
    db.delete(row)
    db.commit()
    return {"ok": True}


@router.post("/{project_id}/figures")
def create_figure(project_id: int, payload: FigureIn, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    _owned_project(project_id, db, user)
    f = Figure(project_id=project_id, kind=payload.kind, section_key=payload.section_key, caption=payload.caption, data_json=json.dumps(payload.data_json), order=payload.order)
    db.add(f)
    db.commit()
    db.refresh(f)
    return {"id": f.id}


@router.put("/{project_id}/figures/{figure_id}")
def update_figure(project_id: int, figure_id: int, payload: FigureIn, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    _owned_project(project_id, db, user)
    f = db.query(Figure).filter(Figure.project_id == project_id, Figure.id == figure_id).first()
    if not f:
        raise HTTPException(status_code=404, detail="Figure not found")
    f.kind = payload.kind
    f.section_key = payload.section_key
    f.caption = payload.caption
    f.data_json = json.dumps(payload.data_json)
    f.order = payload.order
    db.commit()
    return {"ok": True}


@router.delete("/{project_id}/figures/{figure_id}")
def delete_figure(project_id: int, figure_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    _owned_project(project_id, db, user)
    f = db.query(Figure).filter(Figure.project_id == project_id, Figure.id == figure_id).first()
    if not f:
        raise HTTPException(status_code=404, detail="Figure not found")
    db.delete(f)
    db.commit()
    return {"ok": True}


@router.post("/{project_id}/ai/guidance")
def ai_guidance(project_id: int, payload: dict, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    _owned_project(project_id, db, user)
    section_key = payload.get("section_key", "intro")
    text = payload.get("text", "")
    mode = payload.get("mode", "points")
    files = db.query(SourceFile).filter(SourceFile.project_id == project_id).limit(5).all()
    sources = [{"id": f.id, "filename": f.filename, "excerpt": f.extracted_text[:500]} for f in files]
    return generate_guidance(section_key, text, sources, mode)


@router.get("/{project_id}/export/markdown")
def export_markdown(project_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    project = _owned_project(project_id, db, user)
    sections = db.query(Section).filter(Section.project_id == project_id).all()
    by_key = {s.key: s for s in sections}
    order = ["intro", "lit.a", "lit.r", "lit.s", "methods", "findings", "discussion", "conclusion"]
    lines = [f"# {project.title}", "", f"_Type: {project.doc_type} · Method: {project.method}_", ""]
    for k in order:
        s = by_key.get(k)
        if not s:
            continue
        lines.append(f"## {s.title}")
        lines.append("")
        lines.append(s.text_plain.strip() or "_Not written yet._")
        lines.append("")
    return PlainTextResponse("\n".join(lines), media_type="text/markdown")
