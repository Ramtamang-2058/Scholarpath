from datetime import datetime
from typing import Any

from pydantic import BaseModel, ConfigDict


class AdminLoginIn(BaseModel):
    email: str = ""
    password: str = ""
    master_key: str = ""


class SystemControlOut(BaseModel):
    id: int
    allow_registration: bool
    maintenance_mode: bool
    maintenance_message: str
    default_plan: str
    ai_mode_override: str
    announcement_banner: str
    updated_at: datetime

    model_config = ConfigDict(from_attributes=True)


class SystemControlUpdate(BaseModel):
    allow_registration: bool | None = None
    maintenance_mode: bool | None = None
    maintenance_message: str | None = None
    default_plan: str | None = None
    ai_mode_override: str | None = None
    announcement_banner: str | None = None


class AdminUserUpdate(BaseModel):
    name: str | None = None
    plan: str | None = None
    is_active: bool | None = None
    is_admin: bool | None = None
    reset_password: str | None = None


class AdminProjectUpdate(BaseModel):
    stage: str | None = None
    doc_type: str | None = None
    method: str | None = None
    title: str | None = None


class ActionItemCreate(BaseModel):
    title: str
    description: str = ""
    category: str = "operations"
    priority: str = "medium"
    status: str = "todo"
    assignee: str = "Admin"
    project_id: int | None = None
    user_id: int | None = None
    due_note: str = ""


class ActionItemUpdate(BaseModel):
    title: str | None = None
    description: str | None = None
    category: str | None = None
    priority: str | None = None
    status: str | None = None
    assignee: str | None = None
    project_id: int | None = None
    user_id: int | None = None
    due_note: str | None = None


class ActivityLogOut(BaseModel):
    id: int
    actor_email: str
    actor_role: str
    category: str
    action: str
    target_type: str
    target_id: str
    detail: dict[str, Any]
    port: int
    created_at: datetime
