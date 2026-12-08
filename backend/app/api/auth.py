from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.api.deps import get_current_user
from app.core.config import settings
from app.core.security import create_access_token, hash_password, verify_password
from app.db.session import get_db
from app.models.entities import User
from app.schemas.auth import LoginIn, RegisterIn, TokenOut, UserOut
from app.services.control_state import get_or_create_controls, log_activity

router = APIRouter(prefix="/auth", tags=["auth"])


@router.post("/register", response_model=TokenOut)
def register(payload: RegisterIn, db: Session = Depends(get_db)):
    ctrl = get_or_create_controls(db)
    if not ctrl.allow_registration:
        raise HTTPException(status_code=403, detail="Registration is currently closed by administrator")
    if ctrl.maintenance_mode:
        msg = ctrl.maintenance_message.strip() or "System is temporarily in maintenance mode"
        raise HTTPException(status_code=503, detail=msg)
    if db.query(User).filter(User.email == payload.email.lower()).first():
        raise HTTPException(status_code=400, detail="Email already registered")
    if len(payload.password) < 8:
        raise HTTPException(status_code=400, detail="Password must be at least 8 characters")
    user = User(
        email=payload.email.lower(),
        name=payload.name.strip(),
        password_hash=hash_password(payload.password),
        plan=ctrl.default_plan or "free",
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    log_activity(
        db,
        actor_email=user.email,
        actor_role="user",
        category="auth",
        action="user.registered",
        target_type="user",
        target_id=user.id,
        detail={"plan": user.plan},
        port=settings.main_port,
    )
    return TokenOut(access_token=create_access_token(user.email))


@router.post("/login", response_model=TokenOut)
def login(payload: LoginIn, db: Session = Depends(get_db)):
    user = db.query(User).filter(User.email == payload.email.lower()).first()
    if not user or not verify_password(payload.password, user.password_hash):
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Invalid credentials")
    if not user.is_active:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Account suspended by administrator")
    ctrl = get_or_create_controls(db)
    if ctrl.maintenance_mode and not user.is_admin:
        msg = ctrl.maintenance_message.strip() or "System is temporarily in maintenance mode"
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=msg)
    log_activity(
        db,
        actor_email=user.email,
        actor_role="admin" if user.is_admin else "user",
        category="auth",
        action="user.login",
        target_type="user",
        target_id=user.id,
        port=settings.main_port,
    )
    return TokenOut(access_token=create_access_token(user.email))


@router.get("/me", response_model=UserOut)
def me(user: User = Depends(get_current_user)):
    return user
