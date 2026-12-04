from datetime import datetime

from pydantic import BaseModel, Field


class SectionUpsert(BaseModel):
    key: str
    title: str
    content_json: dict = Field(default_factory=dict)
    text_plain: str = ""
    word_count: int = 0


class ProjectCreate(BaseModel):
    title: str
    doc_type: str = "thesis"
    method: str = "qualitative"
    template_json: dict = Field(default_factory=dict)


class ProjectOut(BaseModel):
    id: int
    title: str
    doc_type: str
    method: str
    template_json: dict
    created_at: datetime
    updated_at: datetime

    class Config:
        from_attributes = True


class VersionCreate(BaseModel):
    label: str
    auto: bool = False
    snapshot_json: dict


class FigureIn(BaseModel):
    kind: str
    section_key: str
    caption: str = ""
    data_json: dict = Field(default_factory=dict)
    order: int = 0
