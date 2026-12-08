from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field


class SectionUpsert(BaseModel):
    key: str
    title: str
    content_json: dict = Field(default_factory=dict)
    text_plain: str = ""
    word_count: int = 0


class SectionStateUpdate(BaseModel):
    discuss_json: list[dict] | None = None
    brief_text: str | None = None
    brief_finalized: bool | None = None
    done_points_json: dict | None = None


class DiscussMessageIn(BaseModel):
    message: str


class ProjectCreate(BaseModel):
    title: str
    topic: str = ""
    doc_type: str = "thesis"
    method: str = "qualitative"
    template_json: dict = Field(default_factory=dict)
    themes_json: list[dict] = Field(default_factory=list)


class ProjectUpdate(BaseModel):
    title: str | None = None
    topic: str | None = None
    doc_type: str | None = None
    method: str | None = None
    template_json: dict | None = None
    plan_json: list[dict] | None = None
    themes_json: list[dict] | None = None


class ProjectOut(BaseModel):
    id: int
    title: str
    topic: str
    doc_type: str
    method: str
    template_json: dict
    plan_json: list[dict]
    themes_json: list[dict]
    created_at: datetime
    updated_at: datetime

    model_config = ConfigDict(from_attributes=True)


class VersionCreate(BaseModel):
    label: str
    auto: bool = False
    snapshot_json: dict


class FigureIn(BaseModel):
    ref_key: str = ""
    kind: str
    section_key: str
    caption: str = ""
    data_json: dict = Field(default_factory=dict)
    order: int = 0


class FigureReorderIn(BaseModel):
    ordered_ids: list[int]


class ReferenceIn(BaseModel):
    cite_key: str = ""
    authors: str
    year: str
    title: str
    venue: str = ""
    doi_url: str = ""


class BibtexImportIn(BaseModel):
    bibtex: str


class ScreeningBatchIn(BaseModel):
    titles: list[str]


class ScreeningDecisionIn(BaseModel):
    decision: str  # pending | keep | skip


class FileAnalysisUpdate(BaseModel):
    agree: str | None = None  # agree | disagree | null
    notes: str | None = None
    stance: str | None = None
    section_hint: str | None = None
