"""
Esquemas Pydantic para Términos y Condiciones versionados (`terms_and_conditions`)
y registro de aceptación (`terms_acceptances`).
"""
from datetime import datetime
from typing import Optional, List
from pydantic import BaseModel, Field, ConfigDict


class TermsCreate(BaseModel):
    version: str = Field(..., min_length=1, max_length=20, examples=["1.0"])
    title: str = Field(..., min_length=3, max_length=150, examples=["Términos de Uso y Privacidad Vigía"])
    content: str = Field(..., min_length=10)
    is_current: bool = Field(default=True)


class TermsResponse(BaseModel):
    id: int
    version: str
    title: str
    content: str
    is_current: bool
    published_at: datetime
    created_at: datetime
    updated_at: datetime

    model_config = ConfigDict(from_attributes=True)


class TermsAcceptRequest(BaseModel):
    accepted: bool = Field(default=True)


class TermsAcceptanceResponse(BaseModel):
    id: int
    user_id: int
    terms_id: int
    accepted: bool
    accepted_at: datetime

    model_config = ConfigDict(from_attributes=True)


class UserTermsStatusResponse(BaseModel):
    has_current_terms: bool
    current_terms_id: Optional[int] = None
    current_version: Optional[str] = None
    accepted: bool
    accepted_at: Optional[datetime] = None
