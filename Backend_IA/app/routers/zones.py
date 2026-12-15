"""
Endpoints REST para la Administración de Zonas del recinto (Vigía RF-15).
"""
from typing import Optional
from fastapi import APIRouter, Depends, Query, Request, status
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.dependencies.auth import get_current_active_user, require_roles
from app.models.user import User
from app.models.enums import UserRole
from app.schemas.zone import ZoneCreate, ZoneUpdate, ZoneResponse, ZoneListResponse
from app.services.zone_service import ZoneService

router = APIRouter(prefix="/api/zones", tags=["Gestión de Zonas"])


@router.get(
    "",
    response_model=ZoneListResponse,
    status_code=status.HTTP_200_OK,
    summary="Listar zonas físicas monitoreadas",
    description="Accesible para admin, operator y auditor.",
)
def list_zones(
    page: int = Query(1, ge=1),
    size: int = Query(20, ge=1, le=100),
    is_active: Optional[bool] = Query(None),
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db),
) -> ZoneListResponse:
    return ZoneService(db).list_zones(page=page, size=size, is_active=is_active)


@router.post(
    "",
    response_model=ZoneResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Registrar una nueva zona física",
    description="Exclusivo para admin.",
)
def create_zone(
    body: ZoneCreate,
    request: Request,
    current_user: User = Depends(require_roles([UserRole.ADMIN])),
    db: Session = Depends(get_db),
) -> ZoneResponse:
    client_ip = request.client.host if request.client else None
    return ZoneService(db).create_zone(body, current_user=current_user, client_ip=client_ip)


@router.get(
    "/{zone_id}",
    response_model=ZoneResponse,
    status_code=status.HTTP_200_OK,
    summary="Obtener detalle de una zona por ID",
)
def get_zone_by_id(
    zone_id: int,
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db),
) -> ZoneResponse:
    return ZoneService(db).get_by_id(zone_id)


@router.put(
    "/{zone_id}",
    response_model=ZoneResponse,
    status_code=status.HTTP_200_OK,
    summary="Actualizar una zona",
    description="Exclusivo para admin.",
)
def update_zone(
    zone_id: int,
    body: ZoneUpdate,
    request: Request,
    current_user: User = Depends(require_roles([UserRole.ADMIN])),
    db: Session = Depends(get_db),
) -> ZoneResponse:
    client_ip = request.client.host if request.client else None
    return ZoneService(db).update_zone(zone_id, body, current_user=current_user, client_ip=client_ip)


@router.delete(
    "/{zone_id}",
    response_model=ZoneResponse,
    status_code=status.HTTP_200_OK,
    summary="Desactivar una zona (borrado lógico)",
    description="Exclusivo para admin.",
)
def delete_zone(
    zone_id: int,
    request: Request,
    current_user: User = Depends(require_roles([UserRole.ADMIN])),
    db: Session = Depends(get_db),
) -> ZoneResponse:
    client_ip = request.client.host if request.client else None
    return ZoneService(db).soft_delete_zone(zone_id, current_user=current_user, client_ip=client_ip)
