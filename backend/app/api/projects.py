import contextlib
import json
import re
import secrets
import time
from pathlib import Path
from typing import Annotated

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
    Survey,
    SurveyResponse,
    User,
    Version,
)
from app.schemas.project import (
    BibtexImportIn,
    DiscussMessageIn,
    FigureIn,
    FigureReorderIn,
    FileAnalysisUpdate,
    HumanizeIn,
    ProjectCreate,
    ProjectOut,
    ProjectUpdate,
    PromoteProjectIn,
    ReferenceIn,
    ScreeningBatchIn,
    ScreeningDecisionIn,
    SectionStateUpdate,
    SectionUpsert,
    SurveyCreate,
    SurveyUpdate,
    VersionCreate,
)
from app.services.agents import (
    build_selective_context_bus,
    humanize_all_sections,
    run_multi_agent_pipeline,
)
from app.services.control_state import log_activity
from app.services.ai import (
    analyze_knowledge_graph,
    analyze_paper,
    audit_manuscript,
    build_keyword_sets,
    build_research_plan,
    discuss_reply,
    generate_concept_map,
    generate_guidance,
    get_discuss_questions,
    humanize_draft,
    screen_titles,
)
from app.services.data_analysis import (
    analyze_qualitative_lines,
    analyze_survey_responses,
    analyze_tabular_bytes,
    drop_columns_from_tabular_bytes,
    evaluate_dataset_formula,
    generate_bar_chart_png,
    scan_image_document,
)
from app.services.exporter import (
    _parse_margin,
    _parse_margin_opt,
    export_docx_bytes,
    export_markdown_doc,
)
from app.services.parser import extract_file_lines, infer_section_hint
from app.services.surveys import (
    generate_google_apps_script,
    generate_starter_questions,
    responses_to_csv_bytes,
)
from app.services.template_parser import parse_university_template

router = APIRouter(prefix="/projects", tags=["projects"])

MARGIN_SIDES = ("margin_top", "margin_bottom", "margin_left", "margin_right")

DEFAULT_TEMPLATE = {
    "name": "Thesis standard",
    "font": "Times New Roman",
    "size": 12,
    "lh": "1.5",
    "margin": "1.25",
    "margin_top": "1.25",
    "margin_bottom": "1.25",
    "margin_left": "1.25",
    "margin_right": "1.25",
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
    "institution": "",
    "department": "",
    "degree": "",
    "supervisor": "",
    "custom_template_name": "",
}


def _format_margin(val: float) -> str:
    rounded = round(val, 2)
    formatted = f"{rounded:.2f}".rstrip("0").rstrip(".")
    return formatted or "0"


def normalize_template_json(raw_tpl: dict | None, prev_tpl: dict | None = None) -> dict:
    raw = raw_tpl if isinstance(raw_tpl, dict) else {}

    if prev_tpl is None:
        merged = {**DEFAULT_TEMPLATE, **raw}
        base_margin = _parse_margin(raw.get("margin"), 1.25)
        for side in MARGIN_SIDES:
            side_val = _parse_margin(raw.get(side), base_margin) if side in raw else base_margin
            merged[side] = _format_margin(side_val)
    else:
        existing = normalize_template_json(prev_tpl)
        merged = {**existing, **raw}
        existing_base = _parse_margin(existing.get("margin"), 1.25)
        parsed_incoming_margin = _parse_margin_opt(raw.get("margin")) if "margin" in raw else None
        base_margin = existing_base if parsed_incoming_margin is None else parsed_incoming_margin
        has_any_side = any(side in raw for side in MARGIN_SIDES)
        margin_changed = (
            parsed_incoming_margin is not None
            and _format_margin(parsed_incoming_margin) != existing["margin"]
        )

        if parsed_incoming_margin is not None and not has_any_side:
            formatted_base = _format_margin(base_margin)
            for side in MARGIN_SIDES:
                merged[side] = formatted_base
        else:
            for side in MARGIN_SIDES:
                side_fallback = (
                    base_margin
                    if margin_changed
                    else _parse_margin(existing.get(side), base_margin)
                )
                side_val = _parse_margin(raw.get(side), side_fallback) if side in raw else side_fallback
                merged[side] = _format_margin(side_val)

    side_vals = [merged[side] for side in MARGIN_SIDES]
    merged["margin"] = side_vals[0] if len(set(side_vals)) == 1 else merged["margin_top"]
    return merged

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


def _project_out(project: Project, *, include_internal_tpl: bool = False) -> dict:
    tpl = normalize_template_json(_loads(project.template_json, {}))
    if not include_internal_tpl:
        tpl.pop("custom_docx_path", None)
    plan = _loads(project.plan_json, [])
    themes = _loads(project.themes_json, DEFAULT_THEMES)
    custom_secs = _loads(project.custom_sections_json, [])
    cmap = _loads(project.concept_map_json, {"nodes": [], "edges": []})
    if not isinstance(cmap, dict):
        cmap = {"nodes": [], "edges": []}
    cmap.setdefault("nodes", [])
    cmap.setdefault("edges", [])
    return {
        "id": project.id,
        "title": project.title,
        "topic": project.topic or "",
        "doc_type": project.doc_type,
        "method": project.method,
        "stage": project.stage or ("proposal" if project.doc_type == "proposal" else "drafting"),
        "template_json": tpl,
        "plan_json": plan,
        "themes_json": themes if themes else DEFAULT_THEMES,
        "custom_sections_json": custom_secs if isinstance(custom_secs, list) else [],
        "concept_map_json": cmap,
        "playground_text": project.playground_text or "",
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


VALID_FIGURE_KINDS = {"figure", "table", "equation"}
IMAGE_KEYS = {"image_path", "image_filename", "image_mime", "image_updated_at"}
EXT_TO_MIME = {
    ".png": "image/png",
    ".jpg": "image/jpeg",
    ".jpeg": "image/jpeg",
    ".webp": "image/webp",
    ".gif": "image/gif",
    ".svg": "image/svg+xml",
}
MAX_FIGURE_IMAGE_BYTES = 10 * 1024 * 1024


def _safe_unlink_upload(path_str: str | None) -> None:
    if not path_str:
        return
    with contextlib.suppress(OSError):
        upload_root = Path(settings.upload_dir).resolve()
        resolved = Path(path_str).resolve()
        if resolved.is_relative_to(upload_root) and resolved.is_file():
            resolved.unlink(missing_ok=True)


def _figure_out(f: Figure, *, include_image_path: bool = False) -> dict:
    raw_data = _loads(f.data_json, {})
    data = raw_data if isinstance(raw_data, dict) else {}
    has_image = bool(data.get("image_path"))
    sanitized = dict(data) if include_image_path else {k: v for k, v in data.items() if k != "image_path"}
    return {
        "id": f.id,
        "ref_key": f.ref_key or f"o{f.id}",
        "kind": f.kind,
        "section_key": f.section_key,
        "caption": f.caption,
        "data_json": sanitized,
        "order": f.order,
        "has_image": has_image,
        "image_url": f"/api/projects/{f.project_id}/figures/{f.id}/image" if has_image else None,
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
    raw_tpl = dict(payload.template_json or {})
    if not raw_tpl.get("title"):
        raw_tpl["title"] = title
    tpl = normalize_template_json(raw_tpl)
    themes = payload.themes_json or DEFAULT_THEMES
    plan = build_research_plan(title, payload.topic, payload.doc_type, payload.method, 0)
    stage = payload.stage or ("proposal" if payload.doc_type == "proposal" else "drafting")
    project = Project(
        owner_id=user.id,
        title=title,
        topic=payload.topic.strip(),
        doc_type=payload.doc_type,
        method=payload.method,
        stage=stage,
        template_json=json.dumps(tpl),
        plan_json=json.dumps(plan),
        themes_json=json.dumps(themes),
        concept_map_json=json.dumps({"nodes": [], "edges": []}),
        playground_text="",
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
    log_activity(
        db,
        actor_email=user.email,
        actor_role="user",
        category="project",
        action="project.created",
        target_type="project",
        target_id=project.id,
        detail={"title": project.title, "doc_type": project.doc_type},
        port=settings.main_port,
    )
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
    if payload.stage is not None:
        project.stage = payload.stage
    if payload.template_json is not None:
        raw_existing = _loads(project.template_json, {})
        existing_tpl = normalize_template_json(raw_existing)
        incoming_tpl = dict(payload.template_json)
        incoming_tpl.pop("custom_docx_path", None)
        cur_tpl = normalize_template_json(incoming_tpl, prev_tpl=existing_tpl)
        if raw_existing.get("custom_docx_path"):
            cur_tpl["custom_docx_path"] = raw_existing["custom_docx_path"]
        project.template_json = json.dumps(cur_tpl)
    if payload.plan_json is not None:
        project.plan_json = json.dumps(payload.plan_json)
    if payload.themes_json is not None:
        project.themes_json = json.dumps(payload.themes_json)
    if payload.custom_sections_json is not None:
        project.custom_sections_json = json.dumps(payload.custom_sections_json)
    if payload.concept_map_json is not None:
        project.concept_map_json = json.dumps(payload.concept_map_json)
    if payload.playground_text is not None:
        project.playground_text = payload.playground_text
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
    ext = Path(safe).suffix.lower()
    extracted, lines = extract_file_lines(safe, mime, content)
    resolved_hint = infer_section_hint(safe, extracted) if section_hint in {"auto", "general", ""} else section_hint

    if ext in {".png", ".jpg", ".jpeg", ".webp"} or mime.startswith("image/"):
        scan = scan_image_document(safe, mime, content)
        lines = scan["lines"]
        extracted = "\n".join(lines)
        analysis = {
            "stance": "Scanned image",
            "stance_reason": scan["compact_summary"],
            "key_points": [{"line": i + 1, "text": ln} for i, ln in enumerate(lines[:5])],
            "agree": None,
            "notes": "",
            "scan": scan,
        }
    elif ext in {".csv", ".tsv", ".xlsx"}:
        try:
            tab = analyze_tabular_bytes(safe, content)
            lines = [tab["compact_summary"]] + [
                f"{r[0]} | n={r[1]} | {r[2]} | {r[3]}" for r in tab["summary_table"]["rows"]
            ]
            extracted = "\n".join(lines)
            analysis = {
                "stance": "Dataset",
                "stance_reason": tab["compact_summary"],
                "key_points": [{"line": i + 1, "text": ln} for i, ln in enumerate(lines[:5])],
                "agree": None,
                "notes": "",
                "data_summary": tab,
            }
        except Exception:
            analysis = analyze_paper(project.topic or project.title, safe, lines)
    else:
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
def create_figure(
    project_id: int,
    payload: FigureIn,
    db: Annotated[Session, Depends(get_db)],
    user: Annotated[User, Depends(get_current_user)],
):
    _owned_project(project_id, db, user)
    if payload.kind not in VALID_FIGURE_KINDS:
        raise HTTPException(status_code=400, detail="Invalid figure kind")

    incoming = payload.data_json if isinstance(payload.data_json, dict) else {}
    clean_data = {k: v for k, v in incoming.items() if k not in IMAGE_KEYS and k != "clear_image"}

    ref_key = payload.ref_key.strip()
    if not ref_key:
        prefix = {"figure": "f", "table": "t", "equation": "e"}[payload.kind]
        existing_keys = {
            row[0]
            for row in db.query(Figure.ref_key).filter(Figure.project_id == project_id).all()
            if row[0]
        }
        n = 1
        while f"{prefix}{n}" in existing_keys:
            n += 1
        ref_key = f"{prefix}{n}"

    order = payload.order
    if order <= 0:
        existing_orders = [
            row[0]
            for row in db.query(Figure.order).filter(Figure.project_id == project_id).all()
            if row[0] is not None
        ]
        max_order = max(existing_orders, default=0)
        order = max(0, max_order) + 1

    f = Figure(
        project_id=project_id,
        ref_key=ref_key,
        kind=payload.kind,
        section_key=payload.section_key,
        caption=payload.caption,
        data_json=json.dumps(clean_data),
        order=order,
    )
    db.add(f)
    db.commit()
    db.refresh(f)
    return _figure_out(f)


@router.post("/{project_id}/figures/reorder")
def reorder_figures(
    project_id: int,
    payload: FigureReorderIn,
    db: Annotated[Session, Depends(get_db)],
    user: Annotated[User, Depends(get_current_user)],
):
    _owned_project(project_id, db, user)
    figs = (
        db.query(Figure)
        .filter(Figure.project_id == project_id)
        .order_by(Figure.order.asc(), Figure.id.asc())
        .all()
    )
    by_id = {f.id: f for f in figs}
    seen: set[int] = set()
    next_order = 1
    for fid in payload.ordered_ids:
        if fid in by_id and fid not in seen:
            by_id[fid].order = next_order
            seen.add(fid)
            next_order += 1
    for f in figs:
        if f.id not in seen:
            f.order = next_order
            next_order += 1
    db.commit()
    updated = (
        db.query(Figure)
        .filter(Figure.project_id == project_id)
        .order_by(Figure.order.asc(), Figure.id.asc())
        .all()
    )
    return [_figure_out(f) for f in updated]


@router.put("/{project_id}/figures/{figure_id}")
def update_figure(
    project_id: int,
    figure_id: int,
    payload: FigureIn,
    db: Annotated[Session, Depends(get_db)],
    user: Annotated[User, Depends(get_current_user)],
):
    _owned_project(project_id, db, user)
    if payload.kind not in VALID_FIGURE_KINDS:
        raise HTTPException(status_code=400, detail="Invalid figure kind")
    f = db.query(Figure).filter(Figure.project_id == project_id, Figure.id == figure_id).first()
    if not f:
        raise HTTPException(status_code=404, detail="Figure not found")

    raw_existing = _loads(f.data_json, {})
    existing = raw_existing if isinstance(raw_existing, dict) else {}
    incoming = payload.data_json if isinstance(payload.data_json, dict) else {}
    clear_image = bool(incoming.get("clear_image"))

    next_data = {k: v for k, v in incoming.items() if k not in IMAGE_KEYS and k != "clear_image"}
    if clear_image:
        _safe_unlink_upload(existing.get("image_path"))
    else:
        for k in IMAGE_KEYS:
            if k in existing:
                next_data[k] = existing[k]

    if payload.ref_key.strip():
        f.ref_key = payload.ref_key.strip()
    f.kind = payload.kind
    f.section_key = payload.section_key
    f.caption = payload.caption
    f.data_json = json.dumps(next_data)
    if payload.order > 0:
        f.order = payload.order
    db.commit()
    db.refresh(f)
    return _figure_out(f)


@router.post("/{project_id}/figures/{figure_id}/image")
async def upload_figure_image(
    project_id: int,
    figure_id: int,
    db: Annotated[Session, Depends(get_db)],
    user: Annotated[User, Depends(get_current_user)],
    file: Annotated[UploadFile, File()],
):
    _owned_project(project_id, db, user)
    f = db.query(Figure).filter(Figure.project_id == project_id, Figure.id == figure_id).first()
    if not f:
        raise HTTPException(status_code=404, detail="Figure not found")

    raw_name = Path(file.filename or "").name
    ext = Path(raw_name).suffix.lower()
    if ext not in EXT_TO_MIME:
        raise HTTPException(status_code=400, detail="Unsupported image format")

    content = await file.read()
    if not content:
        raise HTTPException(status_code=400, detail="Uploaded image is empty")
    if len(content) > MAX_FIGURE_IMAGE_BYTES:
        raise HTTPException(status_code=413, detail="Image exceeds 10 MB limit")

    stem = re.sub(r"[^a-zA-Z0-9._\-]+", "_", Path(raw_name).stem).strip("._") or "figure"
    safe_name = f"{stem}{ext}"
    image_mime = EXT_TO_MIME[ext]

    fig_dir = Path(settings.upload_dir).resolve() / str(project_id) / "figures"
    fig_dir.mkdir(parents=True, exist_ok=True)
    ts_ms = int(time.time() * 1000)
    dest = (fig_dir / f"{figure_id}_{ts_ms}_{safe_name}").resolve()
    if not dest.is_relative_to(fig_dir):
        raise HTTPException(status_code=400, detail="Invalid filename")
    dest.write_bytes(content)

    raw_existing = _loads(f.data_json, {})
    existing = raw_existing if isinstance(raw_existing, dict) else {}
    old_path = existing.get("image_path")
    if old_path:
        with contextlib.suppress(OSError):
            if Path(old_path).resolve() != dest:
                _safe_unlink_upload(old_path)

    existing["image_path"] = str(dest)
    existing["image_filename"] = safe_name
    existing["image_mime"] = image_mime
    existing["image_updated_at"] = ts_ms
    f.data_json = json.dumps(existing)
    db.commit()
    db.refresh(f)
    return _figure_out(f)


@router.get("/{project_id}/figures/{figure_id}/image")
def get_figure_image(
    project_id: int,
    figure_id: int,
    db: Annotated[Session, Depends(get_db)],
    user: Annotated[User, Depends(get_current_user)],
):
    _owned_project(project_id, db, user)
    f = db.query(Figure).filter(Figure.project_id == project_id, Figure.id == figure_id).first()
    if not f:
        raise HTTPException(status_code=404, detail="Figure not found")

    raw_data = _loads(f.data_json, {})
    data = raw_data if isinstance(raw_data, dict) else {}
    image_path = data.get("image_path")
    if not image_path:
        raise HTTPException(status_code=404, detail="Figure image not found")

    upload_root = Path(settings.upload_dir).resolve()
    try:
        resolved = Path(image_path).resolve()
    except OSError as exc:
        raise HTTPException(status_code=404, detail="Figure image not found") from exc

    if not resolved.is_relative_to(upload_root) or not resolved.is_file():
        raise HTTPException(status_code=404, detail="Figure image not found")

    ext = resolved.suffix.lower()
    media_type = EXT_TO_MIME.get(ext, "application/octet-stream")
    headers = {
        "Cache-Control": "private, max-age=300",
        "X-Content-Type-Options": "nosniff",
    }
    if ext == ".svg":
        raw_fn = str(data.get("image_filename") or resolved.name)
        safe_fn = re.sub(r"[^a-zA-Z0-9._\-]+", "_", Path(raw_fn).name) or "figure.svg"
        headers["Content-Security-Policy"] = "default-src 'none'; style-src 'unsafe-inline'"
        headers["Content-Disposition"] = f'attachment; filename="{safe_fn}"'

    return Response(content=resolved.read_bytes(), media_type=media_type, headers=headers)


@router.delete("/{project_id}/figures/{figure_id}/image")
def delete_figure_image(
    project_id: int,
    figure_id: int,
    db: Annotated[Session, Depends(get_db)],
    user: Annotated[User, Depends(get_current_user)],
):
    _owned_project(project_id, db, user)
    f = db.query(Figure).filter(Figure.project_id == project_id, Figure.id == figure_id).first()
    if not f:
        raise HTTPException(status_code=404, detail="Figure not found")

    raw_existing = _loads(f.data_json, {})
    existing = raw_existing if isinstance(raw_existing, dict) else {}
    _safe_unlink_upload(existing.get("image_path"))
    for k in IMAGE_KEYS:
        existing.pop(k, None)
    f.data_json = json.dumps(existing)
    db.commit()
    db.refresh(f)
    return _figure_out(f)


@router.delete("/{project_id}/figures/{figure_id}")
def delete_figure(
    project_id: int,
    figure_id: int,
    db: Annotated[Session, Depends(get_db)],
    user: Annotated[User, Depends(get_current_user)],
):
    _owned_project(project_id, db, user)
    f = db.query(Figure).filter(Figure.project_id == project_id, Figure.id == figure_id).first()
    if not f:
        raise HTTPException(status_code=404, detail="Figure not found")
    raw_existing = _loads(f.data_json, {})
    if isinstance(raw_existing, dict):
        _safe_unlink_upload(raw_existing.get("image_path"))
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
        project=_project_out(project, include_internal_tpl=True),
        sections=[{"key": s.key, "title": s.title, "text_plain": s.text_plain} for s in sections],
        figures=[_figure_out(f, include_image_path=True) for f in figures],
        references=[_ref_out(r) for r in refs],
    )
    safe_name = re.sub(r"[^a-zA-Z0-9_\-]+", "_", project.title).strip("_") or "paperwise"
    log_activity(
        db,
        actor_email=user.email,
        actor_role="user",
        category="project",
        action="project.exported_docx",
        target_type="project",
        target_id=project.id,
        detail={"title": project.title},
        port=settings.main_port,
    )
    return Response(
        content=data,
        media_type="application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        headers={"Content-Disposition": f'attachment; filename="{safe_name}.docx"'},
    )


@router.post("/{project_id}/promote", response_model=ProjectOut)
def promote_proposal(
    project_id: int,
    payload: PromoteProjectIn,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Promote a research proposal into a thesis, research paper, or manuscript without losing text."""
    project = _owned_project(project_id, db, user)
    target = payload.target_doc_type
    if target not in {"thesis", "research_paper", "manuscript"}:
        raise HTTPException(status_code=400, detail="Target doc_type must be thesis, research_paper, or manuscript")

    sections = db.query(Section).filter(Section.project_id == project_id).all()
    by_key = {s.key: s for s in sections}
    snapshot = {s.key: s.text_plain for s in sections}
    db.add(Version(project_id=project.id, label="Before promoting proposal", auto=False, snapshot_json=json.dumps({"sections": snapshot})))

    # Merge proposal front sections cleanly into Introduction if intro does not yet exist
    intro_parts = []
    for p_key, heading in (
        ("title_rationale", "# Background and rationale"),
        ("problem_statement", "# Problem statement"),
        ("objectives", "# Research questions and objectives"),
    ):
        sec = by_key.get(p_key)
        if sec and sec.text_plain.strip():
            intro_parts.append(f"{heading}\n{sec.text_plain.strip()}")

    if intro_parts:
        merged_intro = "\n\n".join(intro_parts)
        intro_sec = by_key.get("intro")
        if intro_sec and intro_sec.text_plain.strip():
            intro_sec.text_plain = f"{intro_sec.text_plain.strip()}\n\n{merged_intro}"
        elif intro_sec:
            intro_sec.text_plain = merged_intro
        else:
            intro_sec = Section(project_id=project.id, key="intro", title="Introduction", text_plain=merged_intro)
            db.add(intro_sec)
        intro_sec.word_count = len(intro_sec.text_plain.split())
        intro_sec.content_json = json.dumps({"type": "doc", "text": intro_sec.text_plain})

        # Also seed the Introduction AI brief from Proposal so AI guidance stays grounded in Proposal
        intro_brief_lines = [
            f"• Proposal carry-over ({k}): {by_key[k].text_plain.strip()[:220]}"
            for k in ("title_rationale", "problem_statement", "objectives")
            if k in by_key and by_key[k].text_plain.strip()
        ]
        if intro_brief_lines:
            st = _get_or_create_state(project.id, "intro", db)
            st.brief_text = "\n".join(intro_brief_lines)
            st.brief_finalized = True

    file_count = db.query(SourceFile).filter(SourceFile.project_id == project_id, SourceFile.status == "active").count()
    project.doc_type = target
    project.stage = "drafting"
    project.plan_json = json.dumps(build_research_plan(project.title, project.topic, target, project.method, file_count))
    db.commit()
    db.refresh(project)
    return _project_out(project)


@router.post("/{project_id}/concept-map/generate")
def generate_project_concept_map(
    project_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    project = _owned_project(project_id, db, user)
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
    cmap = generate_concept_map(project.title, project.topic, project.method, files_data)
    project.concept_map_json = json.dumps({"nodes": cmap["nodes"], "edges": cmap["edges"]})
    db.commit()
    return cmap


@router.post("/{project_id}/ai/humanize")
def ai_humanize(
    project_id: int,
    payload: HumanizeIn,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    project = _owned_project(project_id, db, user)
    return humanize_draft(
        text=payload.text,
        section_key=payload.section_key,
        tone=payload.tone,
        method=project.method,
    )


@router.post("/{project_id}/template/upload")
async def upload_university_template(
    project_id: int,
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    project = _owned_project(project_id, db, user)
    safe = Path(file.filename or "template.docx").name.replace("/", "_")
    ext = Path(safe).suffix.lower()
    if ext not in {".docx", ".pdf", ".txt", ".md"}:
        raise HTTPException(status_code=400, detail="Supported template formats: .docx, .pdf, .txt, .md")

    content = await file.read()
    if len(content) > 15 * 1024 * 1024:
        raise HTTPException(status_code=413, detail="Template file must be <= 15 MB")

    parsed = parse_university_template(safe, content)
    raw_existing = _loads(project.template_json, {})
    prev_tpl = normalize_template_json(raw_existing)

    if ext == ".docx" and parsed.get("is_docx_base"):
        root = Path(settings.upload_dir) / "templates" / str(project_id)
        root.mkdir(parents=True, exist_ok=True)
        dest = root / f"{int(time.time() * 1000)}_{safe}"
        dest.write_bytes(content)
        _safe_unlink_upload(raw_existing.get("custom_docx_path"))
        parsed["custom_docx_path"] = str(dest)
    elif raw_existing.get("custom_docx_path"):
        parsed["custom_docx_path"] = raw_existing["custom_docx_path"]

    parsed.pop("is_docx_base", None)
    merged = normalize_template_json(parsed, prev_tpl=prev_tpl)
    if parsed.get("custom_docx_path"):
        merged["custom_docx_path"] = parsed["custom_docx_path"]
    project.template_json = json.dumps(merged)
    db.commit()
    db.refresh(project)
    return {
        "project": _project_out(project),
        "extracted": {k: v for k, v in parsed.items() if k != "custom_docx_path"},
    }


@router.delete("/{project_id}/template/custom")
def clear_university_template(
    project_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    project = _owned_project(project_id, db, user)
    raw_existing = _loads(project.template_json, {})
    _safe_unlink_upload(raw_existing.get("custom_docx_path"))
    raw_existing.pop("custom_docx_path", None)
    raw_existing["custom_template_name"] = ""
    project.template_json = json.dumps(normalize_template_json(raw_existing))
    db.commit()
    db.refresh(project)
    return _project_out(project)


@router.post("/{project_id}/data/analyze")
async def analyze_data_upload(
    project_id: int,
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Run local zero-token tabular statistics, qualitative coding, or image scan and attach to Findings."""
    project = _owned_project(project_id, db, user)
    safe = Path(file.filename or "dataset.csv").name.replace("/", "_")
    ext = Path(safe).suffix.lower()
    mime = file.content_type or "application/octet-stream"
    content = await file.read()

    root = Path(settings.upload_dir) / str(project_id)
    root.mkdir(parents=True, exist_ok=True)
    dest = root / f"{int(time.time() * 1000)}_{safe}"
    dest.write_bytes(content)

    if ext in {".csv", ".tsv", ".xlsx"}:
        result = analyze_tabular_bytes(safe, content)
        lines = [result["compact_summary"]] + [
            f"{r[0]} | n={r[1]} | {r[2]} | {r[3]}" for r in result["summary_table"]["rows"]
        ]
        analysis = {
            "stance": "Dataset",
            "stance_reason": result["compact_summary"],
            "key_points": [{"line": i + 1, "text": ln} for i, ln in enumerate(lines[:5])],
            "data_summary": result,
            "readonly": True,
            "origin": "upload",
        }
    elif ext in {".png", ".jpg", ".jpeg", ".webp"} or mime.startswith("image/"):
        scan = scan_image_document(safe, mime, content)
        lines = scan["lines"]
        result = {
            "kind": "image_scan",
            "filename": safe,
            "summary_table": {"cols": ["Attribute", "Value"], "rows": [["Format", scan["format"]], ["Dimensions", f"{scan['width']}x{scan['height']}"]]},
            "compact_summary": scan["compact_summary"],
            "scan": scan,
        }
        analysis = {
            "stance": "Scanned image",
            "stance_reason": scan["compact_summary"],
            "key_points": [{"line": i + 1, "text": ln} for i, ln in enumerate(lines[:5])],
            "scan": scan,
            "readonly": True,
            "origin": "upload",
        }
    else:
        _extracted, lines = extract_file_lines(safe, mime, content)
        result = analyze_qualitative_lines(safe, lines, project.topic or project.title)
        analysis = {
            "stance": "Qualitative data",
            "stance_reason": result["compact_summary"],
            "key_points": [{"line": i + 1, "text": ln} for i, ln in enumerate(lines[:5])],
            "data_summary": result,
            "readonly": True,
            "origin": "upload",
        }

    row = SourceFile(
        project_id=project_id,
        filename=safe,
        storage_path=str(dest),
        mime=mime,
        section_hint="Findings",
        status="active",
        extracted_text="\n".join(lines),
        lines_json=json.dumps(lines),
        analysis_json=json.dumps(analysis),
    )
    db.add(row)
    db.commit()
    db.refresh(row)
    return {"file": _file_out(row), "analysis": result}


@router.post("/{project_id}/data/formula")
def run_data_formula(
    project_id: int,
    payload: dict,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Evaluate a safe SPSS/Excel-style formula on an uploaded tabular file."""
    _owned_project(project_id, db, user)
    file_id = payload.get("file_id")
    expression = str(payload.get("expression") or "").strip()
    if not file_id or not expression:
        raise HTTPException(status_code=400, detail="file_id and expression are required")
    row = db.query(SourceFile).filter(SourceFile.project_id == project_id, SourceFile.id == file_id).first()
    if not row or not row.storage_path or not Path(row.storage_path).is_file():
        raise HTTPException(status_code=404, detail="Dataset file not found on disk")
    content = Path(row.storage_path).read_bytes()
    try:
        return evaluate_dataset_formula(row.filename, content, expression)
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc


@router.post("/{project_id}/data/generate-chart")
def generate_chart_figure(
    project_id: int,
    payload: dict,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Generate a publication-style PNG chart from data and save it as a numbered Figure in Findings."""
    _owned_project(project_id, db, user)
    title = str(payload.get("title") or "Empirical comparison chart").strip()
    labels = [str(x) for x in (payload.get("labels") or [])]
    raw_vals = payload.get("values") or []
    try:
        values = [float(v) for v in raw_vals]
    except (TypeError, ValueError) as exc:
        raise HTTPException(status_code=400, detail="Chart values must be numeric") from exc
    if not labels or not values or len(labels) != len(values):
        raise HTTPException(status_code=400, detail="labels and values must be non-empty and equal length")

    png_bytes = generate_bar_chart_png(title, labels, values)
    max_order = max((fg.order for fg in db.query(Figure).filter(Figure.project_id == project_id).all()), default=0)
    fig = Figure(
        project_id=project_id,
        ref_key="",
        kind="figure",
        section_key=str(payload.get("section_key") or "findings"),
        caption=title,
        data_json="{}",
        order=max_order + 1,
    )
    db.add(fig)
    db.commit()
    db.refresh(fig)
    fig.ref_key = f"f{fig.id}"

    fig_dir = Path(settings.upload_dir).resolve() / str(project_id) / "figures"
    fig_dir.mkdir(parents=True, exist_ok=True)
    dest = fig_dir / f"{fig.id}_{int(time.time() * 1000)}_chart.png"
    dest.write_bytes(png_bytes)

    fig.data_json = json.dumps({
        "image_path": str(dest),
        "image_filename": "generated_chart.png",
        "image_mime": "image/png",
        "image_updated_at": int(time.time() * 1000),
    })
    db.commit()
    db.refresh(fig)
    return _figure_out(fig)


@router.get("/{project_id}/context-bus")
def get_context_bus(project_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    project = _owned_project(project_id, db, user)
    sections = db.query(Section).filter(Section.project_id == project_id).all()
    files = db.query(SourceFile).filter(SourceFile.project_id == project_id).all()
    figures = db.query(Figure).filter(Figure.project_id == project_id).order_by(Figure.order.asc(), Figure.id.asc()).all()
    refs = db.query(Reference).filter(Reference.project_id == project_id).all()
    return build_selective_context_bus(
        project=_project_out(project),
        sections=[{"key": s.key, "title": s.title, "text_plain": s.text_plain, "word_count": s.word_count} for s in sections],
        files=[_file_out(f) for f in files],
        figures=[_figure_out(f) for f in figures],
        references=[_ref_out(r) for r in refs],
    )


@router.post("/{project_id}/agents/run")
def run_agents(
    project_id: int,
    payload: dict | None = None,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    project = _owned_project(project_id, db, user)
    target_section = (payload or {}).get("target_section") or "intro"
    sections = db.query(Section).filter(Section.project_id == project_id).all()
    files = db.query(SourceFile).filter(SourceFile.project_id == project_id).all()
    figures = db.query(Figure).filter(Figure.project_id == project_id).order_by(Figure.order.asc(), Figure.id.asc()).all()
    refs = db.query(Reference).filter(Reference.project_id == project_id).all()
    files_with_lines = [
        {
            **_file_out(f),
            "lines": _loads(f.lines_json, []),
            "excerpt": f.extracted_text[:2000],
        }
        for f in files
    ]
    out = run_multi_agent_pipeline(
        project=_project_out(project),
        sections=[{"key": s.key, "title": s.title, "text_plain": s.text_plain, "word_count": s.word_count} for s in sections],
        files_with_lines=files_with_lines,
        figures=[_figure_out(f) for f in figures],
        references=[_ref_out(r) for r in refs],
        target_section=target_section,
    )
    log_activity(
        db,
        actor_email=user.email,
        actor_role="user",
        category="agent",
        action="athena.pipeline_run",
        target_type="project",
        target_id=project.id,
        detail={"target_section": target_section, "token_savings_pct": out["context_bus"].get("token_savings_pct", 0)},
        port=settings.main_port,
    )
    return out


@router.post("/{project_id}/agents/humanize-all")
def run_humanize_all(
    project_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Run Athena Voice section-by-section across all drafted sections."""
    project = _owned_project(project_id, db, user)
    sections = db.query(Section).filter(Section.project_id == project_id).order_by(Section.id.asc()).all()
    return humanize_all_sections(
        project=_project_out(project),
        sections=[{"key": s.key, "title": s.title, "text_plain": s.text_plain, "word_count": s.word_count} for s in sections],
    )


@router.post("/{project_id}/concept-map/analyze")
def analyze_project_knowledge_graph(
    project_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Analyze the Obsidian-style concept/knowledge graph with Athena."""
    project = _owned_project(project_id, db, user)
    cmap = _loads(project.concept_map_json, {"nodes": [], "edges": []})
    files = db.query(SourceFile).filter(SourceFile.project_id == project_id, SourceFile.status == "active").all()
    return analyze_knowledge_graph(
        title=project.title,
        topic=project.topic,
        method=project.method,
        cmap=cmap,
        files=[_file_out(f) for f in files],
    )


def _survey_out(s: Survey) -> dict:
    questions = _loads(s.questions_json, [])
    responses = [
        {
            "id": r.id,
            "respondent_label": r.respondent_label or "Anonymous",
            "answers": _loads(r.answers_json, {}),
            "created_at": r.created_at.isoformat() if r.created_at else "",
        }
        for r in (s.responses or [])
    ]
    return {
        "id": s.id,
        "project_id": s.project_id,
        "share_token": s.share_token,
        "title": s.title,
        "description": s.description,
        "is_open": bool(s.is_open),
        "questions": questions,
        "response_count": len(responses),
        "responses": responses,
        "created_at": s.created_at.isoformat() if s.created_at else "",
        "updated_at": s.updated_at.isoformat() if s.updated_at else "",
    }


@router.get("/{project_id}/surveys")
def list_surveys(project_id: int, db: Session = Depends(get_db), user: User = Depends(get_current_user)):
    _owned_project(project_id, db, user)
    rows = db.query(Survey).filter(Survey.project_id == project_id).order_by(Survey.id.desc()).all()
    return [_survey_out(s) for s in rows]


@router.post("/{project_id}/surveys")
def create_survey(
    project_id: int,
    payload: SurveyCreate,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    project = _owned_project(project_id, db, user)
    questions = [q.model_dump() for q in payload.questions]
    if payload.generate_with_athena or not questions:
        questions = generate_starter_questions(project.title, project.topic, project.method)
    row = Survey(
        project_id=project_id,
        share_token=secrets.token_urlsafe(9),
        title=(payload.title or f"{project.title} — Survey").strip()[:255],
        description=payload.description.strip(),
        questions_json=json.dumps(questions),
        is_open=payload.is_open,
    )
    db.add(row)
    db.commit()
    db.refresh(row)
    return _survey_out(row)


@router.patch("/{project_id}/surveys/{survey_id}")
def update_survey(
    project_id: int,
    survey_id: int,
    payload: SurveyUpdate,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    _owned_project(project_id, db, user)
    row = db.query(Survey).filter(Survey.project_id == project_id, Survey.id == survey_id).first()
    if not row:
        raise HTTPException(status_code=404, detail="Survey not found")
    if payload.title is not None:
        row.title = payload.title.strip()[:255] or row.title
    if payload.description is not None:
        row.description = payload.description.strip()
    if payload.questions is not None:
        row.questions_json = json.dumps([q.model_dump() for q in payload.questions])
    if payload.is_open is not None:
        row.is_open = payload.is_open
    db.commit()
    db.refresh(row)
    return _survey_out(row)


@router.delete("/{project_id}/surveys/{survey_id}")
def delete_survey(
    project_id: int,
    survey_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    _owned_project(project_id, db, user)
    row = db.query(Survey).filter(Survey.project_id == project_id, Survey.id == survey_id).first()
    if not row:
        raise HTTPException(status_code=404, detail="Survey not found")
    db.delete(row)
    db.commit()
    return {"ok": True}


@router.get("/{project_id}/surveys/{survey_id}/apps-script")
def get_survey_apps_script(
    project_id: int,
    survey_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    _owned_project(project_id, db, user)
    row = db.query(Survey).filter(Survey.project_id == project_id, Survey.id == survey_id).first()
    if not row:
        raise HTTPException(status_code=404, detail="Survey not found")
    questions = _loads(row.questions_json, [])
    script = generate_google_apps_script(row.title, row.description, questions)
    safe_name = re.sub(r"[^a-zA-Z0-9_-]+", "_", row.title.strip()).strip("_") or "paperwise_survey"
    return {"filename": f"{safe_name}_google_form.gs", "script": script}


@router.post("/{project_id}/surveys/{survey_id}/sync-to-data-lab")
def sync_survey_to_data_lab(
    project_id: int,
    survey_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Sync or refresh a read-only live survey snapshot CSV in Findings and run zero-token stats."""
    _owned_project(project_id, db, user)
    row = db.query(Survey).filter(Survey.project_id == project_id, Survey.id == survey_id).first()
    if not row:
        raise HTTPException(status_code=404, detail="Survey not found")
    out = _survey_out(row)
    if out["response_count"] == 0:
        raise HTTPException(status_code=400, detail="Collect at least 1 survey response before analyzing in Data Lab")

    filename, csv_bytes = responses_to_csv_bytes(out["title"], out["questions"], out["responses"])
    root = Path(settings.upload_dir) / str(project_id)
    root.mkdir(parents=True, exist_ok=True)
    dest = root / f"{int(time.time() * 1000)}_{filename}"
    dest.write_bytes(csv_bytes)

    result = analyze_survey_responses(filename, out["title"], out["questions"], out["responses"], csv_bytes)
    lines = [result["compact_summary"]] + [
        f"{r[0]} | n={r[1]} | {r[2]} | {r[3]}" for r in result["summary_table"]["rows"]
    ]
    analysis = {
        "stance": "Dataset (Live Survey)",
        "stance_reason": result["compact_summary"],
        "key_points": [{"line": i + 1, "text": ln} for i, ln in enumerate(lines[:5])],
        "data_summary": result,
        "readonly": True,
        "origin": "survey",
        "survey_id": survey_id,
        "response_count": out["response_count"],
        "synced_at": int(time.time()),
    }

    existing_snapshot = None
    for cand in db.query(SourceFile).filter(SourceFile.project_id == project_id, SourceFile.status == "active").all():
        meta = _loads(cand.analysis_json, {})
        if meta.get("origin") == "survey" and meta.get("survey_id") == survey_id and meta.get("readonly"):
            existing_snapshot = cand
            break

    refreshed = existing_snapshot is not None
    if existing_snapshot is not None:
        _safe_unlink_upload(existing_snapshot.storage_path)
        existing_snapshot.filename = filename
        existing_snapshot.storage_path = str(dest)
        existing_snapshot.extracted_text = "\n".join(lines)
        existing_snapshot.lines_json = json.dumps(lines)
        existing_snapshot.analysis_json = json.dumps(analysis)
        sf = existing_snapshot
    else:
        sf = SourceFile(
            project_id=project_id,
            filename=filename,
            storage_path=str(dest),
            mime="text/csv",
            section_hint="Findings",
            status="active",
            extracted_text="\n".join(lines),
            lines_json=json.dumps(lines),
            analysis_json=json.dumps(analysis),
        )
        db.add(sf)

    db.commit()
    db.refresh(sf)
    return {"file": _file_out(sf), "analysis": result, "refreshed": refreshed}


@router.post("/{project_id}/data/files/{file_id}/duplicate")
def duplicate_data_file(
    project_id: int,
    file_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Create an editable working copy from a read-only original dataset or survey snapshot."""
    project = _owned_project(project_id, db, user)
    orig = db.query(SourceFile).filter(SourceFile.project_id == project_id, SourceFile.id == file_id).first()
    if not orig:
        raise HTTPException(status_code=404, detail="Source file not found")
    if not orig.storage_path or not Path(orig.storage_path).is_file():
        raise HTTPException(status_code=404, detail="Original dataset file not found on disk")

    content = Path(orig.storage_path).read_bytes()
    orig_path = Path(orig.filename or "dataset.csv")
    copy_name = f"{orig_path.stem}_working_copy{orig_path.suffix}"
    root = Path(settings.upload_dir) / str(project_id)
    root.mkdir(parents=True, exist_ok=True)
    dest = root / f"{int(time.time() * 1000)}_{copy_name}"
    dest.write_bytes(content)

    ext = orig_path.suffix.lower()
    if ext in {".csv", ".tsv", ".xlsx"}:
        result = analyze_tabular_bytes(copy_name, content)
        lines = [result["compact_summary"]] + [
            f"{r[0]} | n={r[1]} | {r[2]} | {r[3]}" for r in result["summary_table"]["rows"]
        ]
    else:
        _extracted, lines = extract_file_lines(copy_name, orig.mime, content)
        result = analyze_qualitative_lines(copy_name, lines, project.topic or project.title)

    analysis = {
        "stance": "Working Copy",
        "stance_reason": f"Working copy from {orig.filename} · {result['compact_summary']}",
        "key_points": [{"line": i + 1, "text": ln} for i, ln in enumerate(lines[:5])],
        "data_summary": result,
        "readonly": False,
        "origin": "working_copy",
        "copied_from_file_id": orig.id,
        "copied_from_filename": orig.filename,
    }
    copy_row = SourceFile(
        project_id=project_id,
        filename=copy_name,
        storage_path=str(dest),
        mime=orig.mime,
        section_hint="Findings",
        status="active",
        extracted_text="\n".join(lines),
        lines_json=json.dumps(lines),
        analysis_json=json.dumps(analysis),
    )
    db.add(copy_row)
    db.commit()
    db.refresh(copy_row)
    return {"file": _file_out(copy_row), "analysis": result}


@router.post("/{project_id}/data/files/{file_id}/clean")
def clean_working_copy(
    project_id: int,
    file_id: int,
    payload: dict,
    db: Session = Depends(get_db),
    user: User = Depends(get_current_user),
):
    """Drop selected columns from an editable working copy (never mutates read-only originals)."""
    _owned_project(project_id, db, user)
    row = db.query(SourceFile).filter(SourceFile.project_id == project_id, SourceFile.id == file_id).first()
    if not row:
        raise HTTPException(status_code=404, detail="Source file not found")
    meta = _loads(row.analysis_json, {})
    if meta.get("readonly", True) is not False:
        raise HTTPException(status_code=400, detail="Read-only originals cannot be modified. Duplicate a working copy first.")
    if not row.storage_path or not Path(row.storage_path).is_file():
        raise HTTPException(status_code=404, detail="Working copy file not found on disk")

    drop_cols = [str(c) for c in (payload.get("drop_columns") or []) if str(c).strip()]
    if not drop_cols:
        raise HTTPException(status_code=400, detail="Select at least one column to remove")

    old_path = row.storage_path
    content = Path(old_path).read_bytes()
    try:
        new_name, new_bytes = drop_columns_from_tabular_bytes(row.filename, content, drop_cols)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    root = Path(settings.upload_dir) / str(project_id)
    root.mkdir(parents=True, exist_ok=True)
    dest = root / f"{int(time.time() * 1000)}_{new_name}"
    dest.write_bytes(new_bytes)
    _safe_unlink_upload(old_path)

    result = analyze_tabular_bytes(new_name, new_bytes)
    lines = [result["compact_summary"]] + [
        f"{r[0]} | n={r[1]} | {r[2]} | {r[3]}" for r in result["summary_table"]["rows"]
    ]
    meta["data_summary"] = result
    meta["stance_reason"] = f"Working copy cleaned ({len(drop_cols)} col dropped) · {result['compact_summary']}"
    meta["key_points"] = [{"line": i + 1, "text": ln} for i, ln in enumerate(lines[:5])]
    row.filename = new_name
    row.storage_path = str(dest)
    row.mime = "text/csv"
    row.extracted_text = "\n".join(lines)
    row.lines_json = json.dumps(lines)
    row.analysis_json = json.dumps(meta)
    db.commit()
    db.refresh(row)
    return {"file": _file_out(row), "analysis": result}
