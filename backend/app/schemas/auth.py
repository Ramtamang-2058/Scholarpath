from pydantic import BaseModel, EmailStr


class RegisterIn(BaseModel):
    email: EmailStr
    name: str = ""
    password: str


class LoginIn(BaseModel):
    email: EmailStr
    password: str


class TokenOut(BaseModel):
    access_token: str
    token_type: str = "bearer"


class UserOut(BaseModel):
    id: int
    email: str
    name: str
    plan: str

    class Config:
        from_attributes = True
