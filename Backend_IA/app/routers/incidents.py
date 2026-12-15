"""
Endpoints REST para la Gestión de Incidentes, Historial, Simulación,
Silenciado de Alarmas y Revisión Humana (Vigía).
"""
from datetime import datetime
from typing import Optional, List
from fastapi import APIRouter, Depends, Query, Request, status
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.dependencies.auth import get_current_active_user, require_roles
from app.models.user import User
from app.models.enums import UserRole, ReviewStatus
from app.schemas.incident import (
    IncidentSimulateRequest,
    IncidentReviewRequest,
    IncidentResponse,
    IncidentListResponse,
)
from app.schemas.evidence import EvidenceResponse
from app.repositories.evidence_repository import EvidenceRepository
from app.services.incident_service import IncidentService

router = APIRouter(prefix="/api/incidents", tags=["Incidentes y Alarmas"])


@router.get(
    "",
    response_model=IncidentListResponse,
    status_code=status.HTTP_200_OK,
    summary="Listar historial de incidentes con filtros y paginación",
    description="Permitido para admin, operator y auditor.",
)
def list_incidents(
    page: int = Query(1, ge=1),
    size: int = Query(20, ge=1, le=100),
    camera_id: Optional[int] = Query(None),
    zone_id: Optional[int] = Query(None),
    category_id: Optional[int] = Query(None),
    review_status: Optional[ReviewStatus] = Query(None),
    alarm_active: Optional[bool] = Query(None),
    start_date: Optional[datetime] = Query(None),
    end_date: Optional[datetime] = Query(None),
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db),
) -> IncidentListResponse:
    return IncidentService(db).list_incidents(
        page=page,
        size=size,
        camera_id=camera_id,
        zone_id=zone_id,
        category_id=category_id,
        review_status=review_status,
        alarm_active=alarm_active,
        start_date=start_date,
        end_date=end_date,
    )


@router.post(
    "/simulate",
    response_model=IncidentResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Generar incidente simulado de prueba (system_test)",
    description="Permite probar alertas, evidencias, sirenas y WebSockets marcando el registro como 'system_test' (excluido de estadísticas).",
)
def simulate_incident(
    body: IncidentSimulateRequest,
    request: Request,
    current_user: User = Depends(require_roles([UserRole.ADMIN, UserRole.OPERATOR])),
    db: Session = Depends(get_db),
) -> IncidentResponse:
    client_ip = request.client.host if request.client else None
    return IncidentService(db).create_simulated_incident(body, current_user=current_user, client_ip=client_ip)


@router.get(
    "/{incident_id}",
    response_model=IncidentResponse,
    status_code=status.HTTP_200_OK,
    summary="Obtener detalle completo de un incidente",
    description="Accesible para admin, operator y auditor.",
)
def get_incident(
    incident_id: int,
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db),
) -> IncidentResponse:
    return IncidentService(db).get_by_id(incident_id)


@router.patch(
    "/{incident_id}/silence",
    response_model=IncidentResponse,
    status_code=status.HTTP_200_OK,
    summary="Silenciar alarma de un incidente",
    description="Permitido para admin y operator. Desactiva alarm_active, apaga sirenas de la zona y emite evento WebSocket.",
)
def silence_incident_alarm(
    incident_id: int,
    request: Request,
    current_user: User = Depends(require_roles([UserRole.ADMIN, UserRole.OPERATOR])),
    db: Session = Depends(get_db),
) -> IncidentResponse:
    client_ip = request.client.host if request.client else None
    return IncidentService(db).silence_alarm(incident_id, current_user=current_user, client_ip=client_ip)


@router.patch(
    "/{incident_id}/review",
    response_model=IncidentResponse,
    status_code=status.HTTP_200_OK,
    summary="Revisar o reclasificar un incidente",
    description="Permitido para admin y operator. Valida si fue 'confirmed', 'false_positive' o 'system_test'.",
)
def review_incident(
    incident_id: int,
    body: IncidentReviewRequest,
    request: Request,
    current_user: User = Depends(require_roles([UserRole.ADMIN, UserRole.OPERATOR])),
    db: Session = Depends(get_db),
) -> IncidentResponse:
    client_ip = request.client.host if request.client else None
    return IncidentService(db).review_incident(incident_id, body, current_user=current_user, client_ip=client_ip)


@router.get(
    "/{incident_id}/evidence",
    response_model=List[EvidenceResponse],
    status_code=status.HTTP_200_OK,
    summary="Listar evidencias forenses asociadas a un incidente",
    description="Accesible para admin, operator y auditor.",
)
def list_incident_evidence(
    incident_id: int,
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db),
) -> List[EvidenceResponse]:
    IncidentService(db).get_by_id(incident_id)
    evidences = EvidenceRepository(db).get_by_incident(incident_id)
    return [EvidenceResponse.model_validate(e) for e in evidences]
