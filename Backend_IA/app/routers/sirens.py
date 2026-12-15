"""
Endpoints REST para Administración y Control de Sirenas Físicas Arduino (Vigía RF-08, RF-12).
"""
from typing import Optional
from fastapi import APIRouter, Depends, Query, Request, status
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.dependencies.auth import get_current_active_user, require_roles
from app.models.user import User
from app.models.enums import UserRole
from app.schemas.siren import (
    SirenCreate,
    SirenUpdate,
    SirenResponse,
    SirenListResponse,
    SirenCommandResponse,
)
from app.services.siren_service import SirenService

router = APIRouter(prefix="/api/sirens", tags=["Sirenas y Alarmas Físicas"])


@router.get(
    "",
    response_model=SirenListResponse,
    status_code=status.HTTP_200_OK,
    summary="Listar sirenas registradas",
    description="Accesible para admin, operator y auditor.",
)
def list_sirens(
    page: int = Query(1, ge=1),
    size: int = Query(20, ge=1, le=100),
    zone_id: Optional[int] = Query(None),
    is_active: Optional[bool] = Query(None),
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db),
) -> SirenListResponse:
    return SirenService(db).list_sirens(page=page, size=size, zone_id=zone_id, is_active=is_active)


@router.post(
    "",
    response_model=SirenResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Registrar una sirena Arduino (Serial/Bluetooth)",
    description="Exclusivo para admin.",
)
def create_siren(
    body: SirenCreate,
    request: Request,
    current_user: User = Depends(require_roles([UserRole.ADMIN])),
    db: Session = Depends(get_db),
) -> SirenResponse:
    client_ip = request.client.host if request.client else None
    return SirenService(db).create_siren(body, current_user=current_user, client_ip=client_ip)


@router.put(
    "/{siren_id}",
    response_model=SirenResponse,
    status_code=status.HTTP_200_OK,
    summary="Actualizar configuración de una sirena",
    description="Exclusivo para admin.",
)
def update_siren(
    siren_id: int,
    body: SirenUpdate,
    request: Request,
    current_user: User = Depends(require_roles([UserRole.ADMIN])),
    db: Session = Depends(get_db),
) -> SirenResponse:
    client_ip = request.client.host if request.client else None
    return SirenService(db).update_siren(siren_id, body, current_user=current_user, client_ip=client_ip)


@router.delete(
    "/{siren_id}",
    response_model=SirenResponse,
    status_code=status.HTTP_200_OK,
    summary="Desactivar una sirena (borrado lógico)",
    description="Exclusivo para admin.",
)
def delete_siren(
    siren_id: int,
    request: Request,
    current_user: User = Depends(require_roles([UserRole.ADMIN])),
    db: Session = Depends(get_db),
) -> SirenResponse:
    client_ip = request.client.host if request.client else None
    return SirenService(db).soft_delete_siren(siren_id, current_user=current_user, client_ip=client_ip)


@router.post(
    "/{siren_id}/activate",
    response_model=SirenCommandResponse,
    status_code=status.HTTP_200_OK,
    summary="Activar sirena física",
    description="Permitido para admin y operator.",
)
def activate_siren(
    siren_id: int,
    current_user: User = Depends(require_roles([UserRole.ADMIN, UserRole.OPERATOR])),
    db: Session = Depends(get_db),
) -> SirenCommandResponse:
    return SirenService(db).trigger_siren(siren_id, action="activate", user_id=current_user.id)


@router.post(
    "/{siren_id}/deactivate",
    response_model=SirenCommandResponse,
    status_code=status.HTTP_200_OK,
    summary="Desactivar / silenciar sirena física",
    description="Permitido para admin y operator.",
)
def deactivate_siren(
    siren_id: int,
    current_user: User = Depends(require_roles([UserRole.ADMIN, UserRole.OPERATOR])),
    db: Session = Depends(get_db),
) -> SirenCommandResponse:
    return SirenService(db).trigger_siren(siren_id, action="deactivate", user_id=current_user.id)
