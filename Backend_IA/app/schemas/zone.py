"""
Esquemas Pydantic para la tabla `zones` de Vigía (RF-15).
"""
from datetime import datetime
from typing import Optional, List
from pydantic import BaseModel, Field, ConfigDict


class ZoneBase(BaseModel):
    name: str = Field(..., min_length=2, max_length=100, examples=["Patio Central"])
    description: Optional[str] = Field(None, max_length=255, examples=["Área abierta frente a pabellón principal"])
    is_active: bool = Field(default=True)


class ZoneCreate(ZoneBase):
    pass


class ZoneUpdate(BaseModel):
    name: Optional[str] = Field(None, min_length=2, max_length=100)
    description: Optional[str] = Field(None, max_length=255)
    is_active: Optional[bool] = None


class ZoneResponse(BaseModel):
    id: int
    name: str
    description: Optional[str] = None
    is_active: bool
    created_at: datetime
    updated_at: datetime
    deleted_at: Optional[datetime] = None

    model_config = ConfigDict(from_attributes=True)


class ZoneListResponse(BaseModel):
    items: List[ZoneResponse]
    total: int
    page: int
    size: int
    pages: int
