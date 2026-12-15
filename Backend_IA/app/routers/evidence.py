"""
Endpoints REST protegidos para Consulta, Descarga Segura y Retención de Evidencias (Vigía).
RF-06, RNF-10, RNF-12.
"""
from typing import Optional
from fastapi import APIRouter, Depends, Query, status, HTTPException
from fastapi.responses import FileResponse
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.dependencies.auth import get_current_active_user, require_roles
from app.models.user import User
from app.models.enums import UserRole
from app.repositories.evidence_repository import EvidenceRepository
from app.schemas.evidence import EvidenceCleanupResponse
from app.services.evidence_service import EvidenceService

router = APIRouter(prefix="/api/evidence", tags=["Evidencias Forenses"])


@router.get(
    "/{evidence_id}/download",
    status_code=status.HTTP_200_OK,
    summary="Descargar archivo privado de evidencia",
    description="Accesible solo para usuarios autenticados (admin, operator, auditor). Previene acceso fuera de storage/.",
)
def download_evidence(
    evidence_id: int,
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db),
):
    ev = EvidenceRepository(db).get_by_id(evidence_id)
    if not ev:
        raise HTTPException(status_code=404, detail=f"Evidencia {evidence_id} no encontrada.")

    safe_path = EvidenceService.get_safe_file_path(ev)
    return FileResponse(path=safe_path)


@router.post(
    "/cleanup",
    response_model=EvidenceCleanupResponse,
    status_code=status.HTTP_200_OK,
    summary="Ejecutar política de retención de evidencias",
    description="Exclusivo para admin. Elimina evidencias más antiguas que 'retention_days'.",
)
def cleanup_evidence(
    retention_days: Optional[int] = Query(None, ge=0, description="Días de retención (por defecto EVIDENCE_RETENTION_DAYS)"),
    current_user: User = Depends(require_roles([UserRole.ADMIN])),
    db: Session = Depends(get_db),
) -> EvidenceCleanupResponse:
    return EvidenceService.cleanup_expired_evidence(db, retention_days=retention_days)
