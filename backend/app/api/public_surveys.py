import json

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app.db.session import get_db
from app.models.entities import Survey, SurveyResponse
from app.schemas.project import SurveyResponseIn

router = APIRouter(prefix="/public/surveys", tags=["public-surveys"])


def _loads(raw: str, fallback):
    try:
        return json.loads(raw) if raw else fallback
    except Exception:
        return fallback


@router.get("/{share_token}")
def get_public_survey(share_token: str, db: Session = Depends(get_db)):
    survey = db.query(Survey).filter(Survey.share_token == share_token).first()
    if not survey:
        raise HTTPException(status_code=404, detail="Survey not found")
    return {
        "share_token": survey.share_token,
        "title": survey.title,
        "description": survey.description,
        "is_open": bool(survey.is_open),
        "questions": _loads(survey.questions_json, []),
    }


@router.post("/{share_token}/responses")
def submit_public_survey_response(
    share_token: str,
    payload: SurveyResponseIn,
    db: Session = Depends(get_db),
):
    survey = db.query(Survey).filter(Survey.share_token == share_token).first()
    if not survey:
        raise HTTPException(status_code=404, detail="Survey not found")
    if not survey.is_open:
        raise HTTPException(status_code=403, detail="This survey is currently closed for new responses")

    questions = _loads(survey.questions_json, [])
    answers = payload.answers or {}
    for q in questions:
        if not q.get("required"):
            continue
        qid = q.get("id")
        val = answers.get(qid)
        missing = val is None or (isinstance(val, str) and not val.strip()) or (isinstance(val, list) and len(val) == 0)
        if missing:
            raise HTTPException(status_code=400, detail=f"Required question missing: {q.get('title', qid)}")

    row = SurveyResponse(
        survey_id=survey.id,
        respondent_label=(payload.respondent_label or "Anonymous").strip()[:120] or "Anonymous",
        answers_json=json.dumps(answers),
    )
    db.add(row)
    db.commit()
    db.refresh(row)
    return {
        "ok": True,
        "id": row.id,
        "created_at": row.created_at.isoformat() if row.created_at else "",
    }
