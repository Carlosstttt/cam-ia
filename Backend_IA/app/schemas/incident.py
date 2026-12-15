"""
Esquemas Pydantic para Incidentes, Silenciado de Alarmas y Revisión Humana (`incidents`).
RF-02, RF-09, RF-12, RF-18, RF-20.
"""
from datetime import datetime
from decimal import Decimal
from typing import Optional, List
from pydantic import BaseModel, Field, ConfigDict
from app.models.enums import ReviewStatus, SeverityLevel
from app.schemas.evidence import EvidenceResponse


class IncidentSimulateRequest(BaseModel):
    camera_id: int = Field(..., ge=1, description="ID de la cámara origen")
    category_code: str = Field(default="PHYSICAL_ASSAULT", description="Código de categoría (ej. PHYSICAL_ASSAULT, ACCIDENTAL_FALL)")
    confidence: float = Field(default=0.88, ge=0.0, le=1.0)
    capture_snapshot: bool = Field(default=True, description="Generar imagen de evidencia de prueba")


class IncidentReviewRequest(BaseModel):
    review_status: ReviewStatus = Field(..., description="confirmed, false_positive, system_test o pending")
    category_id: Optional[int] = Field(None, ge=1, description="Opcional: reclasificar categoría del incidente")


class IncidentResponse(BaseModel):
    id: int
    camera_id: int
    category_id: int
    confidence: Decimal
    occurred_at: datetime
    alarm_active: bool
    silenced_by: Optional[int] = None
    silenced_at: Optional[datetime] = None
    review_status: ReviewStatus
    reviewed_by: Optional[int] = None
    reviewed_at: Optional[datetime] = None
    created_at: datetime
    updated_at: datetime
    # Datos enriquecidos opcionales para el dashboard
    camera_name: Optional[str] = None
    zone_id: Optional[int] = None
    category_code: Optional[str] = None
    category_name: Optional[str] = None
    severity_level: Optional[SeverityLevel] = None
    evidences: List[EvidenceResponse] = []

    model_config = ConfigDict(from_attributes=True)


class IncidentListResponse(BaseModel):
    items: List[IncidentResponse]
    total: int
    page: int
    size: int
    pages: int
