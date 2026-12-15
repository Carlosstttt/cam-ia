"""
Esquemas Pydantic para Categorías de Incidentes (`incident_categories`)
y Protocolos Operativos (`protocols`) en Vigía.
"""
from datetime import datetime
from decimal import Decimal
from typing import Optional, List
from pydantic import BaseModel, Field, ConfigDict
from app.models.enums import SeverityLevel


class CategoryUpdate(BaseModel):
    name: Optional[str] = Field(None, min_length=2, max_length=100)
    severity_level: Optional[SeverityLevel] = None
    confidence_threshold: Optional[Decimal] = Field(None, ge=Decimal("0.00"), le=Decimal("1.00"))
    persistence_ms: Optional[int] = Field(None, ge=0, le=60000)
    is_active: Optional[bool] = None


class CategoryResponse(BaseModel):
    id: int
    code: str
    name: str
    severity_level: SeverityLevel
    confidence_threshold: Decimal
    persistence_ms: int
    is_active: bool
    created_at: datetime
    updated_at: datetime

    model_config = ConfigDict(from_attributes=True)


class ProtocolBase(BaseModel):
    category_id: int = Field(..., ge=1)
    title: str = Field(..., min_length=3, max_length=150, examples=["Protocolo de Respuesta ante Agresión Física"])
    steps: str = Field(..., min_length=5, examples=["1. Verificar cámara en vivo. 2. Activar sirena. 3. Contactar guardia."])
    is_active: bool = Field(default=True)


class ProtocolCreate(ProtocolBase):
    pass


class ProtocolUpdate(BaseModel):
    category_id: Optional[int] = Field(None, ge=1)
    title: Optional[str] = Field(None, min_length=3, max_length=150)
    steps: Optional[str] = Field(None, min_length=5)
    is_active: Optional[bool] = None


class ProtocolResponse(BaseModel):
    id: int
    category_id: int
    title: str
    steps: str
    is_active: bool
    created_at: datetime
    updated_at: datetime
    deleted_at: Optional[datetime] = None

    model_config = ConfigDict(from_attributes=True)


class ProtocolListResponse(BaseModel):
    items: List[ProtocolResponse]
    total: int
    page: int
    size: int
    pages: int
