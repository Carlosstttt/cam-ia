"""
Esquemas Pydantic para Evidencia Forense (`evidence`).
RF-06, RNF-10, RNF-12.
"""
from datetime import datetime
from typing import List
from pydantic import BaseModel, ConfigDict
from app.models.enums import EvidenceType


class EvidenceResponse(BaseModel):
    id: int
    incident_id: int
    type: EvidenceType
    file_path: str
    created_at: datetime

    model_config = ConfigDict(from_attributes=True)


class EvidenceCleanupResponse(BaseModel):
    retention_days: int
    deleted_records: int
    deleted_files: int
    freed_bytes: int
