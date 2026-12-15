"""
Esquemas Pydantic para la gestión de Usuarios en Vigía.
Campos fieles a tabla `users`: id, name, email, role, status, created_at, updated_at, deleted_at.
"""
from datetime import datetime
from typing import Optional, List
from pydantic import BaseModel, EmailStr, Field, ConfigDict
from app.models.enums import UserRole, UserStatus


class UserBase(BaseModel):
    name: str = Field(..., min_length=2, max_length=100, examples=["Juan Pérez"])
    email: EmailStr = Field(..., examples=["juan.perez@example.com"])
    role: UserRole = Field(default=UserRole.OPERATOR, examples=[UserRole.OPERATOR])
    status: UserStatus = Field(default=UserStatus.ACTIVE, examples=[UserStatus.ACTIVE])


class UserCreate(UserBase):
    password: str = Field(..., min_length=6, max_length=100, examples=["Seguridad2026*"])


class UserUpdate(BaseModel):
    name: Optional[str] = Field(None, min_length=2, max_length=100)
    email: Optional[EmailStr] = None
    role: Optional[UserRole] = None
    status: Optional[UserStatus] = None
    password: Optional[str] = Field(None, min_length=6, max_length=100)


class UserResponse(BaseModel):
    id: int
    name: str
    email: str
    role: UserRole
    status: UserStatus
    created_at: datetime
    updated_at: datetime
    deleted_at: Optional[datetime] = None

    model_config = ConfigDict(from_attributes=True)


class UserListResponse(BaseModel):
    items: List[UserResponse]
    total: int
    page: int
    size: int
    pages: int
