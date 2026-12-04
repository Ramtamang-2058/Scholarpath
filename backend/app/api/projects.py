import json
import re
import time
from pathlib import Path

from fastapi import APIRouter, Depends, File, Form, HTTPException, Response, UploadFile
from fastapi.responses import PlainTextResponse
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.core.config import settings
from app.db.session import get_db
from app.models.entities import (
    Figure,
    Project,
    Reference,
    ScreeningItem,
    Section,
    SectionState,
    SourceFile,
    User,
    Version,
)
from app.schemas.project import (
    BibtexImportIn,
    DiscussMessageIn,
    FigureIn,
    FileAnalysisUpdate,
    ProjectCreate,
    ProjectOut,
    ProjectUpdate,
    ReferenceIn,
    ScreeningBatchIn,
    ScreeningDecisionIn,
    SectionStateUpdate,
    SectionUpsert,
    VersionCreate,
)
from app.services.ai import (
    analyze_paper,
    audit_manuscript,
    build_keyword_sets,
    build_research_plan,
    discuss_reply,
    generate_guidance,
    get_discuss_questions,
    screen_titles,
)
from app.services.exporter import export_docx_bytes, export_markdown_doc
from app.services.parser import extract_file_lines, infer_section_hint

router = APIRouter(prefix="/projects", tags=["projects"])

DEFAULT_TEMPLATE = {
    "name": "Thesis standard",
    "font": "Times New Roman",
    "size": 12,
    "lh": "1.5",
    "margin": "1.25",
    "ps": "6",
    "num": "doc",
    "tb": "academic",
    "pgf": "roman",
    "pgp": "bc",
    "cite": "ay",
    "title": "",
    "sub": "",
    "author": "",
    "version": "1.0",
}

DEFAULT_THEMES = [
    {"key": "a", "title": "Devices and access"},
    {"key": "r", "title": "Daily routine"},
    {"key": "s", "title": "Family and teacher support"},
]


def _owned_project(project_id: int, db: Session, user: User) -> Project:
    project = db.get(Project, project_id)
    if not project or project.owner_id != user.id:
        raise HTTPException(status_code=404, detail="Project not found")
    return project


def _loads(raw: str | None, fallback):
    if not raw:
        return fallback
    try:
        return json.loads(raw)
    except Exception:
        return fallback


def _project_out(project: Project) -> dict:
    tpl = {**DEFAULT_TEMPLATE, **_loads(project.template_json, {})}
    plan = _loads(project.plan_json, [])
    themes = _loads(project.themes_json, DEFAULT_THEMES)
    return {
        "id": project.id,
        "title": project.title,
        "topic": project.topic or "",
        "doc_type": project.doc_type,
        "method": project.method,
        "template_json": tpl,
        "plan_json": plan,
        "themes_json": themes if themes else DEFAULT_THEMES,
        "created_at": project.created_at,
        "updated_at": project.updated_at,
    }


def _file_out(f: SourceFile) -> dict:
    lines = _loads(f.lines_json, [])
    analysis = _loads(f.analysis_json, {})
    return {
        "id": f.id,
        "filename": f.filename,
        "mime": f.mime,
        "section_hint": f.section_hint,
        "status": f.status or "active",
        "line_count": len(lines),
        "analysis": analysis,
        "created_at": f.created_at,
    }


def _figure_out(f: Figure) -> dict:
    return {
        "id": f.id,
        "ref_key": f.ref_key or f"o{f.id}",
        "kind": f.kind,
        "section_key": f.section_key,
        "caption": f.caption,
        "data_json": _loads(f.data_json, {}),
        "order": f.order,
    }


def _ref_out(r: Reference) -> dict:
    return {
        "id": r.id,
        "cite_key": r.cite_key,
        "authors": r.authors,
        "year": r.year,
        "title": r.title,
        "venue": r.venue,
        "doi_url": r.doi_url,
    }


@router.post("", response_model=ProjectOut)
def create_project(payload: ProjectCreate, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    title = payload.title.strip() or "Untitled project"
    tpl = {**DEFAULT_TEMPLATE, **(payload.template_json or {}), "title": payload.template_json.get("title") or title}
    themes = payload.themes_json or DEFAULT_THEMES
    plan = build_research_plan(title, payload.topic, payload.doc_type, payload.method, 0)
    project = Project(
        owner_id=user.id,
        title=title,
        topic=payload.topic.strip(),
        doc_type=payload.doc_type,
        method=payload.method,
        template_json=json.dumps(tpl),
        plan_json=json.dumps(plan),
        themes_json=json.dumps(themes),
    )
    db.add(project)
    db.commit()
    db.refresh(project)

    # Initial version snapshot
    snap = Version(
        project_id=project.id,
        label="Project started",
        auto=False,
        snapshot_json=json.dumps({"sections": {}}),
    )
    db.add(snap)
    db.commit()
    return _project_out(project)


@router.post("/seed-demo", response_model=ProjectOut)
def seed_demo_project(db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    """Create a realistic sample qualitative thesis project with grounded files, figures, and references."""
    title = "Remote learning and student motivation in rural Nepal"
    topic = "How secondary students in rural Nepal experienced home learning, daily routine, and motivation during school closures."
    tpl = {
        **DEFAULT_TEMPLATE,
        "name": "Thesis standard",
        "title": title,
        "sub": "A phenomenological study across three access tiers",
        "author": user.name or "Researcher",
        "version": "1.0",
    }
    plan = build_research_plan(title, topic, "thesis", "qualitative", 3)
    project = Project(
        owner_id=user.id,
        title=title,
        topic=topic,
        doc_type="thesis",
        method="qualitative",
        template_json=json.dumps(tpl),
        plan_json=json.dumps(plan),
        themes_json=json.dumps(DEFAULT_THEMES),
    )
    db.add(project)
    db.commit()
    db.refresh(project)

    demo_files = [
        (
            "Interview_guide_v2.txt",
            "Methods",
            [
                "Interview guide for student participants, version 2.",
                "Interviews take about forty minutes and are held in Nepali.",
                "Each student is asked about daily routine at home.",
                "Questions then move to family support and study space.",
                "Students are asked how school closure changed their motivation.",
                "Schools were chosen on purpose: three schools with different levels of internet access.",
                "Participants are aged 13 to 16 and give assent with parent consent.",
            ],
        ),
        (
            "Ethics_approval_letter.txt",
            "Methods",
            [
                "University Research Ethics Committee. Approval letter.",
                "Reference number: UREC-2025-0412. Valid for twelve months.",
                "The study may interview students aged 13 to 16.",
                "Parents must give written consent before any interview.",
                "Names are removed from all transcripts and replaced with participant codes.",
                "Audio is deleted immediately after transcription verification.",
                "Interviews in Nepali may be translated by the primary researcher.",
            ],
        ),
        (
            "Home_learning_paper.txt",
            "Literature review",
            [
                "Home learning and student motivation during school closures.",
                "Students described losing their daily routine, and motivation fell with it.",
                "Most said devices were available but unreliable across shared households.",
                "A quiet place to study mattered more than the device itself.",
                "Teachers set work asynchronously but rarely followed up.",
                "Siblings gave more day-to-day academic help than teachers did.",
                "Urban students only; rural schools were not studied in this cohort.",
            ],
        ),
    ]

    for fname, sec_hint, lines in demo_files:
        text = "\n".join(lines)
        analysis = analyze_paper(topic, fname, lines)
        sf = SourceFile(
            project_id=project.id,
            filename=fname,
            storage_path="",
            mime="text/plain",
            section_hint=sec_hint,
            status="active",
            extracted_text=text,
            lines_json=json.dumps(lines),
            analysis_json=json.dumps(analysis),
        )
        db.add(sf)

    demo_sections = [
        ("intro", "Introduction", "Rural secondary students experienced sudden disruption when schools closed. This thesis examines how access, routine, and family support shaped motivation {{e1}} ((s2)).\n\n[[e1]]"),
        ("lit.a", "Devices and access", "Across prior studies, households often owned at least one smartphone, yet shared access and weak bandwidth limited consistent study ((s1,s2))."),
        ("methods", "Methodology", "# Research design\nThe study used a phenomenological approach to understand how students experienced learning at home. Three schools were chosen purposively across different internet access tiers {{f1}}.\n\n# Ethics\nWritten parental consent and student assent were secured prior to all 40-minute Nepali interviews {{t1}}."),
    ]
    sec_snapshot = {}
    for key, stitle, stext in demo_sections:
        wc = len(stext.split())
        sec_snapshot[key] = stext
        db.add(Section(
            project_id=project.id,
            key=key,
            title=stitle,
            content_json=json.dumps({"type": "doc", "text": stext}),
            text_plain=stext,
            word_count=wc,
        ))

    demo_figs = [
        ("f1", "figure", "methods", "Map of the three study schools across internet tiers", {}, 1),
        ("t1", "table", "methods", "Interview participants by school", {"cols": ["School", "n", "Access tier"], "rows": [["School A", "8", "Reliable"], ["School B", "8", "Intermittent"], ["School C", "8", "Offline"]]}, 2),
        ("f2", "figure", "findings", "Reported motivation levels across access tiers", {}, 3),
        ("e1", "equation", "intro", "M = \\frac{R \\cdot S}{B}", {}, 4),
    ]
    for rkey, kind, sec_k, cap, data, order in demo_figs:
        db.add(Figure(project_id=project.id, ref_key=rkey, kind=kind, section_key=sec_k, caption=cap, data_json=json.dumps(data), order=order))

    demo_refs = [
        ("s1", "Sharma", "2020", "Remote schooling challenges in South Asia", "South Asian Journal of Education", ""),
        ("s2", "Bhattarai", "2021", "Home learning and student motivation during school closures", "Nepal Education Review", ""),
        ("s3", "Gurung", "2022", "Rural connectivity and adolescent study routines", "Himalayan Research Quarterly", ""),
    ]
    for ck, au, yr, ti, ve, doi in demo_refs:
        db.add(Reference(project_id=project.id, cite_key=ck, authors=au, year=yr, title=ti, venue=ve, doi_url=doi))

    db.add(Version(project_id=project.id, label="Sample thesis loaded", auto=False, snapshot_json=json.dumps({"sections": sec_snapshot})))
    db.commit()
    db.refresh(project)
    return _project_out(project)


@router.get("", response_model=list[ProjectOut])
def list_projects(db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    projects = db.query(Project).filter(Project.owner_id == user.id).order_by(Project.updated_at.desc()).all()
    return [_project_out(p) for p in projects]


@router.patch("/{project_id}", response_model=ProjectOut)
def update_project(project_id: int, payload: ProjectUpdate, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    project = _owned_project(project_id, db, user)
    if payload.title is not None:
        project.title = payload.title.strip() or project.title
    if payload.topic is not None:
        project.topic = payload.topic.strip()
    if payload.doc_type is not None:
        project.doc_type = payload.doc_type
    if payload.method is not None:
        project.method = payload.method
    if payload.template_json is not None:
        cur_tpl = {**DEFAULT_TEMPLATE, **_loads(project.template_json, {}), **payload.template_json}
        project.template_json = json.dumps(cur_tpl)
    if payload.plan_json is not None:
        project.plan_json = json.dumps(payload.plan_json)
    if payload.themes_json is not None:
        project.themes_json = json.dumps(payload.themes_json)
    db.commit()
    db.refresh(project)
    return _project_out(project)


@router.delete("/{project_id}")
def delete_project(project_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    project = _owned_project(project_id, db, user)
    db.delete(project)
    db.commit()
    return {"ok": True}


@router.get("/{project_id}")
def get_project(project_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    project = _owned_project(project_id, db, user)
    sections = db.query(Section).filter(Section.project_id == project_id).all()
    states = db.query(SectionState).filter(SectionState.project_id == project_id).all()
    versions = db.query(Version).filter(Version.project_id == project_id).order_by(Version.created_at.desc(), Version.id.desc()).limit(60).all()
    files = db.query(SourceFile).filter(SourceFile.project_id == project_id).order_by(SourceFile.created_at.desc()).all()
    figures = db.query(Figure).filter(Figure.project_id == project_id).order_by(Figure.order.asc(), Figure.id.asc()).all()
    refs = db.query(Reference).filter(Reference.project_id == project_id).order_by(Reference.id.asc()).all()
    screening = db.query(ScreeningItem).filter(ScreeningItem.project_id == project_id).order_by(ScreeningItem.id.desc()).all()

    return {
        "project": _project_out(project),
        "sections": [
            {
                "key": s.key,
                "title": s.title,
                "content_json": _loads(s.content_json, {}),
                "text_plain": s.text_plain,
                "word_count": s.word_count,
                "updated_at": s.updated_at,
            }
            for s in sections
        ],
        "section_states": {
            st.section_key: {
                "discuss_json": _loads(st.discuss_json, []),
                "brief_text": st.brief_text or "",
                "brief_finalized": bool(st.brief_finalized),
                "done_points_json": _loads(st.done_points_json, {}),
            }
            for st in states
        },
        "versions": [
            {
                "id": v.id,
                "label": v.label,
                "auto": v.auto,
                "snapshot_json": _loads(v.snapshot_json, {}),
                "created_at": v.created_at,
            }
            for v in versions
        ],
        "files": [_file_out(f) for f in files],
        "figures": [_figure_out(f) for f in figures],
        "references": [_ref_out(r) for r in refs],
        "screening_items": [
            {
                "id": it.id,
                "title": it.title,
                "verdict": it.verdict,
                "reason": it.reason,
                "decision": it.decision,
            }
            for it in screening
        ],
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


def _get_or_create_state(project_id: int, key: str, db: Session) -> SectionState:
    st = db.query(SectionState).filter(SectionState.project_id == project_id, SectionState.section_key == key).first()
    if not st:
        st = SectionState(project_id=project_id, section_key=key)
        db.add(st)
        db.commit()
        db.refresh(st)
    return st


@router.put("/{project_id}/section-state/{key}")
def update_section_state(project_id: int, key: str, payload: SectionStateUpdate, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    _owned_project(project_id, db, user)
    st = _get_or_create_state(project_id, key, db)
    if payload.discuss_json is not None:
        st.discuss_json = json.dumps(payload.discuss_json)
    if payload.brief_text is not None:
        st.brief_text = payload.brief_text
    if payload.brief_finalized is not None:
        st.brief_finalized = payload.brief_finalized
    if payload.done_points_json is not None:
        st.done_points_json = json.dumps(payload.done_points_json)
    db.commit()
    return {
        "discuss_json": _loads(st.discuss_json, []),
        "brief_text": st.brief_text or "",
        "brief_finalized": bool(st.brief_finalized),
        "done_points_json": _loads(st.done_points_json, {}),
    }


@router.post("/{project_id}/section-state/{key}/discuss")
def post_discuss_message(project_id: int, key: str, payload: DiscussMessageIn, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    project = _owned_project(project_id, db, user)
    msg = payload.message.strip()
    if not msg:
        raise HTTPException(status_code=400, detail="Message cannot be empty")
    st = _get_or_create_state(project_id, key, db)
    history = _loads(st.discuss_json, [])
    if not history:
        qs = get_discuss_questions(key, project.method)
        history.append({"role": "ai", "text": qs[0]})
    history.append({"role": "user", "text": msg})
    reply = discuss_reply(key, project.method, history, project.topic)
    history.append({"role": "ai", "text": reply})
    st.discuss_json = json.dumps(history)
    db.commit()
    return {"discuss_json": history}


@router.post("/{project_id}/versions")
def create_version(project_id: int, payload: VersionCreate, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    _owned_project(project_id, db, user)
    v = Version(project_id=project_id, label=payload.label, auto=payload.auto, snapshot_json=json.dumps(payload.snapshot_json))
    db.add(v)
    db.commit()
    db.refresh(v)

    # Cap at 60 versions, removing oldest auto-saved version first (never drop manual snapshots first).
    all_v = db.query(Version).filter(Version.project_id == project_id).order_by(Version.created_at.desc(), Version.id.desc()).all()
    if len(all_v) > 60:
        for old in reversed(all_v):
            if old.auto:
                db.delete(old)
                db.commit()
                break
    return {"ok": True, "id": v.id}


@router.post("/{project_id}/versions/{version_id}/restore")
def restore_version(project_id: int, version_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    _owned_project(project_id, db, user)
    target = db.query(Version).filter(Version.project_id == project_id, Version.id == version_id).first()
    if not target:
        raise HTTPException(status_code=404, detail="Version not found")

    # Save current text first so restore never erases work.
    current_sections = db.query(Section).filter(Section.project_id == project_id).all()
    current_map = {s.key: s.text_plain for s in current_sections}
    safety = Version(
        project_id=project_id,
        label=f"Before restoring “{target.label}”",
        auto=False,
        snapshot_json=json.dumps({"sections": current_map}),
    )
    db.add(safety)

    snap = _loads(target.snapshot_json, {})
    snap_sections = snap.get("sections") or {}
    # Support both dict {key: text} and legacy list [{key, text_plain}]
    if isinstance(snap_sections, list):
        snap_sections = {item.get("key"): item.get("text_plain", "") for item in snap_sections if isinstance(item, dict) and item.get("key")}

    for s in current_sections:
        if s.key not in snap_sections:
            s.text_plain = ""
            s.word_count = 0
            s.content_json = json.dumps({"type": "doc", "text": ""})

    for key, text_val in snap_sections.items():
        text_val = text_val or ""
        wc = len(text_val.split()) if text_val.strip() else 0
        sec = db.query(Section).filter(Section.project_id == project_id, Section.key == key).first()
        if not sec:
            sec = Section(project_id=project_id, key=key, title=key.title())
            db.add(sec)
        sec.text_plain = text_val
        sec.word_count = wc
        sec.content_json = json.dumps({"type": "doc", "text": text_val})

    db.commit()
    return {"ok": True}


@router.post("/{project_id}/files")
async def upload_file(
    project_id: int,
    file: UploadFile = File(...),
    section_hint: str = Form("auto"),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    project = _owned_project(project_id, db, user)
    root = Path(settings.upload_dir) / str(project_id)
    root.mkdir(parents=True, exist_ok=True)
    safe = Path(file.filename or "upload").name.replace("/", "_")
    dest = root / f"{int(time.time() * 1000)}_{safe}"
    content = await file.read()
    dest.write_bytes(content)

    mime = file.content_type or "application/octet-stream"
    extracted, lines = extract_file_lines(safe, mime, content)
    resolved_hint = infer_section_hint(safe, extracted) if section_hint in {"auto", "general", ""} else section_hint
    analysis = analyze_paper(project.topic or project.title, safe, lines)

    row = SourceFile(
        project_id=project_id,
        filename=safe,
        storage_path=str(dest),
        mime=mime,
        section_hint=resolved_hint,
        status="active",
        extracted_text=extracted,
        lines_json=json.dumps(lines),
        analysis_json=json.dumps(analysis),
    )
    db.add(row)
    db.commit()
    db.refresh(row)
    return _file_out(row)


@router.get("/{project_id}/files")
def list_files(project_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    _owned_project(project_id, db, user)
    files = db.query(SourceFile).filter(SourceFile.project_id == project_id).order_by(SourceFile.created_at.desc()).all()
    return [_file_out(f) for f in files]


@router.get("/{project_id}/files/{file_id}/lines")
def get_file_lines(project_id: int, file_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    _owned_project(project_id, db, user)
    row = db.query(SourceFile).filter(SourceFile.project_id == project_id, SourceFile.id == file_id).first()
    if not row:
        raise HTTPException(status_code=404, detail="File not found")
    return {
        "id": row.id,
        "filename": row.filename,
        "section_hint": row.section_hint,
        "status": row.status or "active",
        "lines": _loads(row.lines_json, []),
        "analysis": _loads(row.analysis_json, {}),
    }


@router.patch("/{project_id}/files/{file_id}")
def update_file_analysis(project_id: int, file_id: int, payload: FileAnalysisUpdate, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    _owned_project(project_id, db, user)
    row = db.query(SourceFile).filter(SourceFile.project_id == project_id, SourceFile.id == file_id).first()
    if not row:
        raise HTTPException(status_code=404, detail="File not found")
    analysis = _loads(row.analysis_json, {})
    if payload.agree is not None:
        analysis["agree"] = payload.agree
    if payload.notes is not None:
        analysis["notes"] = payload.notes
    if payload.stance is not None:
        analysis["stance"] = payload.stance
    row.analysis_json = json.dumps(analysis)
    if payload.section_hint is not None:
        row.section_hint = payload.section_hint
    db.commit()
    return _file_out(row)


@router.post("/{project_id}/files/{file_id}/trash")
def trash_file(project_id: int, file_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    _owned_project(project_id, db, user)
    row = db.query(SourceFile).filter(SourceFile.project_id == project_id, SourceFile.id == file_id).first()
    if not row:
        raise HTTPException(status_code=404, detail="File not found")
    row.status = "trash"
    db.commit()
    return {"ok": True}


@router.post("/{project_id}/files/{file_id}/restore")
def restore_file(project_id: int, file_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    _owned_project(project_id, db, user)
    row = db.query(SourceFile).filter(SourceFile.project_id == project_id, SourceFile.id == file_id).first()
    if not row:
        raise HTTPException(status_code=404, detail="File not found")
    row.status = "active"
    db.commit()
    return {"ok": True}


@router.delete("/{project_id}/files/{file_id}")
def delete_file(project_id: int, file_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    _owned_project(project_id, db, user)
    row = db.query(SourceFile).filter(SourceFile.project_id == project_id, SourceFile.id == file_id).first()
    if not row:
        raise HTTPException(status_code=404, detail="File not found")
    if row.storage_path:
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
    f = Figure(
        project_id=project_id,
        ref_key=payload.ref_key,
        kind=payload.kind,
        section_key=payload.section_key,
        caption=payload.caption,
        data_json=json.dumps(payload.data_json),
        order=payload.order,
    )
    db.add(f)
    db.commit()
    db.refresh(f)
    if not f.ref_key:
        f.ref_key = f"o{f.id}"
        db.commit()
    return _figure_out(f)


@router.put("/{project_id}/figures/{figure_id}")
def update_figure(project_id: int, figure_id: int, payload: FigureIn, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    _owned_project(project_id, db, user)
    f = db.query(Figure).filter(Figure.project_id == project_id, Figure.id == figure_id).first()
    if not f:
        raise HTTPException(status_code=404, detail="Figure not found")
    if payload.ref_key:
        f.ref_key = payload.ref_key
    f.kind = payload.kind
    f.section_key = payload.section_key
    f.caption = payload.caption
    f.data_json = json.dumps(payload.data_json)
    f.order = payload.order
    db.commit()
    return _figure_out(f)


@router.delete("/{project_id}/figures/{figure_id}")
def delete_figure(project_id: int, figure_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    _owned_project(project_id, db, user)
    f = db.query(Figure).filter(Figure.project_id == project_id, Figure.id == figure_id).first()
    if not f:
        raise HTTPException(status_code=404, detail="Figure not found")
    db.delete(f)
    db.commit()
    return {"ok": True}


@router.post("/{project_id}/references")
def create_reference(project_id: int, payload: ReferenceIn, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    _owned_project(project_id, db, user)
    ck = payload.cite_key.strip() or f"r{int(time.time() * 1000) % 100000}"
    r = Reference(
        project_id=project_id,
        cite_key=ck,
        authors=payload.authors.strip(),
        year=payload.year.strip(),
        title=payload.title.strip(),
        venue=payload.venue.strip(),
        doi_url=payload.doi_url.strip(),
    )
    db.add(r)
    db.commit()
    db.refresh(r)
    return _ref_out(r)


@router.post("/{project_id}/references/import-bibtex")
def import_bibtex(project_id: int, payload: BibtexImportIn, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    _owned_project(project_id, db, user)
    raw = payload.bibtex or ""
    entries = re.split(r"@\w+\s*\{", raw)[1:]
    created = []
    for entry in entries:
        key_match = re.match(r"([^,\s]+)", entry)
        cite_key = re.sub(r"[^\w]", "", key_match.group(1)) if key_match else f"r{int(time.time() * 1000) % 100000}"

        def field(name: str) -> str:
            m = re.search(rf"{name}\s*=\s*[\{{\"]([^}}\"]+)[\}}\"]", entry, re.IGNORECASE)
            return m.group(1).strip() if m else ""

        authors = field("author") or "Unknown"
        year = field("year") or "n.d."
        title = field("title") or "Untitled"
        venue = field("journal") or field("booktitle") or field("publisher") or ""
        doi = field("doi") or field("url") or ""
        r = Reference(project_id=project_id, cite_key=cite_key, authors=authors, year=year, title=title, venue=venue, doi_url=doi)
        db.add(r)
        db.commit()
        db.refresh(r)
        created.append(_ref_out(r))
    return {"imported": len(created), "references": created}


@router.delete("/{project_id}/references/{ref_id}")
def delete_reference(project_id: int, ref_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    _owned_project(project_id, db, user)
    r = db.query(Reference).filter(Reference.project_id == project_id, Reference.id == ref_id).first()
    if not r:
        raise HTTPException(status_code=404, detail="Reference not found")
    db.delete(r)
    db.commit()
    return {"ok": True}


@router.get("/{project_id}/research/keywords")
def get_keywords(project_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    project = _owned_project(project_id, db, user)
    return build_keyword_sets(project.title, project.topic, project.method)


@router.post("/{project_id}/research/screen")
def batch_screen(project_id: int, payload: ScreeningBatchIn, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    project = _owned_project(project_id, db, user)
    items = screen_titles(project.topic or project.title, payload.titles)
    created = []
    for it in items:
        row = ScreeningItem(project_id=project_id, title=it["title"], verdict=it["verdict"], reason=it["reason"], decision="pending")
        db.add(row)
        db.commit()
        db.refresh(row)
        created.append({"id": row.id, "title": row.title, "verdict": row.verdict, "reason": row.reason, "decision": row.decision})
    return created


@router.patch("/{project_id}/research/screen/{item_id}")
def decide_screening(project_id: int, item_id: int, payload: ScreeningDecisionIn, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    _owned_project(project_id, db, user)
    row = db.query(ScreeningItem).filter(ScreeningItem.project_id == project_id, ScreeningItem.id == item_id).first()
    if not row:
        raise HTTPException(status_code=404, detail="Screening item not found")
    row.decision = payload.decision
    db.commit()
    return {"id": row.id, "decision": row.decision}


@router.delete("/{project_id}/research/screen/{item_id}")
def delete_screening(project_id: int, item_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    _owned_project(project_id, db, user)
    row = db.query(ScreeningItem).filter(ScreeningItem.project_id == project_id, ScreeningItem.id == item_id).first()
    if not row:
        raise HTTPException(status_code=404, detail="Screening item not found")
    db.delete(row)
    db.commit()
    return {"ok": True}


@router.post("/{project_id}/ai/guidance")
def ai_guidance(project_id: int, payload: dict, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    project = _owned_project(project_id, db, user)
    section_key = payload.get("section_key", "intro")
    text = payload.get("text", "")
    mode = payload.get("mode", "points")
    question = payload.get("question", "")

    st = db.query(SectionState).filter(SectionState.project_id == project_id, SectionState.section_key == section_key).first()
    brief_text = st.brief_text if (st and st.brief_finalized) else payload.get("brief_text", "")

    db_files = db.query(SourceFile).filter(SourceFile.project_id == project_id, SourceFile.status == "active").all()
    files_data = [
        {
            "id": f.id,
            "filename": f.filename,
            "section_hint": f.section_hint,
            "status": f.status or "active",
            "lines": _loads(f.lines_json, []),
            "excerpt": f.extracted_text[:2000],
        }
        for f in db_files
    ]
    return generate_guidance(
        section_key=section_key,
        text=text,
        files=files_data,
        mode=mode,
        brief_text=brief_text,
        topic=project.topic or project.title,
        method=project.method,
        question=question,
    )


@router.get("/{project_id}/audit")
def project_audit(project_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    project = _owned_project(project_id, db, user)
    sections = db.query(Section).filter(Section.project_id == project_id).all()
    files = db.query(SourceFile).filter(SourceFile.project_id == project_id).all()
    figures = db.query(Figure).filter(Figure.project_id == project_id).order_by(Figure.order.asc(), Figure.id.asc()).all()
    refs = db.query(Reference).filter(Reference.project_id == project_id).all()
    return audit_manuscript(
        project=_project_out(project),
        sections=[{"key": s.key, "title": s.title, "text_plain": s.text_plain, "word_count": s.word_count} for s in sections],
        files=[_file_out(f) for f in files],
        figures=[_figure_out(f) for f in figures],
        references=[_ref_out(r) for r in refs],
    )


@router.get("/{project_id}/export/markdown")
def export_markdown(project_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    project = _owned_project(project_id, db, user)
    sections = db.query(Section).filter(Section.project_id == project_id).all()
    figures = db.query(Figure).filter(Figure.project_id == project_id).order_by(Figure.order.asc(), Figure.id.asc()).all()
    refs = db.query(Reference).filter(Reference.project_id == project_id).all()
    md = export_markdown_doc(
        project=_project_out(project),
        sections=[{"key": s.key, "title": s.title, "text_plain": s.text_plain} for s in sections],
        figures=[_figure_out(f) for f in figures],
        references=[_ref_out(r) for r in refs],
    )
    return PlainTextResponse(md, media_type="text/markdown")


@router.get("/{project_id}/export/docx")
def export_docx(project_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    project = _owned_project(project_id, db, user)
    sections = db.query(Section).filter(Section.project_id == project_id).all()
    figures = db.query(Figure).filter(Figure.project_id == project_id).order_by(Figure.order.asc(), Figure.id.asc()).all()
    refs = db.query(Reference).filter(Reference.project_id == project_id).all()
    data = export_docx_bytes(
        project=_project_out(project),
        sections=[{"key": s.key, "title": s.title, "text_plain": s.text_plain} for s in sections],
        figures=[_figure_out(f) for f in figures],
        references=[_ref_out(r) for r in refs],
    )
    safe_name = re.sub(r"[^a-zA-Z0-9_\-]+", "_", project.title).strip("_") or "paperwise"
    return Response(
        content=data,
        media_type="application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        headers={"Content-Disposition": f'attachment; filename="{safe_name}.docx"'},
    )
