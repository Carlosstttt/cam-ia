"""
Endpoints REST para Gestión de Categorías (`incident_categories`) y Protocolos (`protocols`).
RF-13, RF-16, RF-19.
"""
import math
from datetime import datetime, timezone
from typing import Optional, List
from fastapi import APIRouter, Depends, Query, Request, status, HTTPException
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.dependencies.auth import get_current_active_user, require_roles
from app.models.user import User
from app.models.incident_category import IncidentCategory
from app.models.protocol import Protocol
from app.models.enums import UserRole
from app.schemas.category_protocol import (
    CategoryUpdate,
    CategoryResponse,
    ProtocolCreate,
    ProtocolUpdate,
    ProtocolResponse,
    ProtocolListResponse,
)
from app.services.audit_service import AuditService

router = APIRouter(tags=["Categorías y Protocolos"])


@router.get(
    "/api/categories",
    response_model=List[CategoryResponse],
    status_code=status.HTTP_200_OK,
    summary="Listar categorías de incidentes configuradas",
)
def list_incident_categories(
    include_inactive: bool = Query(False),
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db),
) -> List[CategoryResponse]:
    query = db.query(IncidentCategory)
    if not include_inactive:
        query = query.filter(IncidentCategory.is_active.is_(True), IncidentCategory.deleted_at.is_(None))
    cats = query.order_by(IncidentCategory.id.asc()).all()
    return [CategoryResponse.model_validate(c) for c in cats]


@router.put(
    "/api/categories/{category_id}",
    response_model=CategoryResponse,
    status_code=status.HTTP_200_OK,
    summary="Actualizar umbrales, severidad o estado de una categoría",
    description="Exclusivo para admin.",
)
def update_incident_category(
    category_id: int,
    body: CategoryUpdate,
    request: Request,
    current_user: User = Depends(require_roles([UserRole.ADMIN])),
    db: Session = Depends(get_db),
) -> CategoryResponse:
    cat = db.query(IncidentCategory).filter(IncidentCategory.id == category_id).first()
    if not cat:
        raise HTTPException(status_code=404, detail=f"Categoría {category_id} no encontrada.")

    if body.name is not None:
        cat.name = body.name.strip()
    if body.severity_level is not None:
        cat.severity_level = body.severity_level
    if body.confidence_threshold is not None:
        cat.confidence_threshold = body.confidence_threshold
    if body.persistence_ms is not None:
        cat.persistence_ms = body.persistence_ms
    if body.is_active is not None:
        cat.is_active = body.is_active
        cat.deleted_at = None if body.is_active else datetime.now(timezone.utc)

    db.commit()
    db.refresh(cat)

    AuditService.log_event(
        accion="ACTUALIZAR_CATEGORIA",
        entidad="incident_categories",
        entidad_id=cat.id,
        usuario_id=current_user.id,
        detalles=f"Categoría '{cat.code}' actualizada (umbral={cat.confidence_threshold}, persistencia={cat.persistence_ms}ms).",
        ip_origen=request.client.host if request.client else None,
    )
    return CategoryResponse.model_validate(cat)


@router.get(
    "/api/protocols",
    response_model=ProtocolListResponse,
    status_code=status.HTTP_200_OK,
    summary="Listar protocolos operativos estándar",
    description="Accesible para admin, operator y auditor.",
)
def list_protocols(
    page: int = Query(1, ge=1),
    size: int = Query(20, ge=1, le=100),
    category_id: Optional[int] = Query(None),
    is_active: Optional[bool] = Query(True),
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db),
) -> ProtocolListResponse:
    query = db.query(Protocol)
    if category_id is not None:
        query = query.filter(Protocol.category_id == category_id)
    if is_active is not None:
        query = query.filter(Protocol.is_active == is_active)

    total = query.count()
    skip = (page - 1) * size
    items = query.order_by(Protocol.id.asc()).offset(skip).limit(size).all()
    pages = math.ceil(total / size) if total > 0 else 1
    return ProtocolListResponse(
        items=[ProtocolResponse.model_validate(p) for p in items],
        total=total,
        page=page,
        size=size,
        pages=pages,
    )


@router.post(
    "/api/protocols",
    response_model=ProtocolResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Crear protocolo de respuesta para una categoría",
    description="Exclusivo para admin.",
)
def create_protocol(
    body: ProtocolCreate,
    request: Request,
    current_user: User = Depends(require_roles([UserRole.ADMIN])),
    db: Session = Depends(get_db),
) -> ProtocolResponse:
    cat = db.query(IncidentCategory).filter(IncidentCategory.id == body.category_id).first()
    if not cat:
        raise HTTPException(status_code=404, detail=f"Categoría {body.category_id} no encontrada.")

    protocol = Protocol(
        category_id=body.category_id,
        title=body.title.strip(),
        steps=body.steps.strip(),
        is_active=body.is_active,
    )
    db.add(protocol)
    db.commit()
    db.refresh(protocol)

    AuditService.log_event(
        accion="CREAR_PROTOCOLO",
        entidad="protocols",
        entidad_id=protocol.id,
        usuario_id=current_user.id,
        detalles=f"Protocolo '{protocol.title}' creado para categoría {cat.code}.",
        ip_origen=request.client.host if request.client else None,
    )
    return ProtocolResponse.model_validate(protocol)


@router.put(
    "/api/protocols/{protocol_id}",
    response_model=ProtocolResponse,
    status_code=status.HTTP_200_OK,
    summary="Actualizar un protocolo operativo",
    description="Exclusivo para admin.",
)
def update_protocol(
    protocol_id: int,
    body: ProtocolUpdate,
    request: Request,
    current_user: User = Depends(require_roles([UserRole.ADMIN])),
    db: Session = Depends(get_db),
) -> ProtocolResponse:
    protocol = db.query(Protocol).filter(Protocol.id == protocol_id).first()
    if not protocol:
        raise HTTPException(status_code=404, detail=f"Protocolo {protocol_id} no encontrado.")

    if body.category_id is not None:
        cat = db.query(IncidentCategory).filter(IncidentCategory.id == body.category_id).first()
        if not cat:
            raise HTTPException(status_code=404, detail=f"Categoría {body.category_id} no encontrada.")
        protocol.category_id = body.category_id
    if body.title is not None:
        protocol.title = body.title.strip()
    if body.steps is not None:
        protocol.steps = body.steps.strip()
    if body.is_active is not None:
        protocol.is_active = body.is_active
        protocol.deleted_at = None if body.is_active else datetime.now(timezone.utc)

    db.commit()
    db.refresh(protocol)

    AuditService.log_event(
        accion="ACTUALIZAR_PROTOCOLO",
        entidad="protocols",
        entidad_id=protocol.id,
        usuario_id=current_user.id,
        detalles=f"Protocolo '{protocol.title}' actualizado.",
        ip_origen=request.client.host if request.client else None,
    )
    return ProtocolResponse.model_validate(protocol)


@router.delete(
    "/api/protocols/{protocol_id}",
    response_model=ProtocolResponse,
    status_code=status.HTTP_200_OK,
    summary="Desactivar un protocolo (borrado lógico)",
    description="Exclusivo para admin.",
)
def delete_protocol(
    protocol_id: int,
    request: Request,
    current_user: User = Depends(require_roles([UserRole.ADMIN])),
    db: Session = Depends(get_db),
) -> ProtocolResponse:
    protocol = db.query(Protocol).filter(Protocol.id == protocol_id).first()
    if not protocol:
        raise HTTPException(status_code=404, detail=f"Protocolo {protocol_id} no encontrado.")

    protocol.is_active = False
    protocol.deleted_at = datetime.now(timezone.utc)
    db.commit()
    db.refresh(protocol)

    AuditService.log_event(
        accion="DESACTIVAR_PROTOCOLO",
        entidad="protocols",
        entidad_id=protocol.id,
        usuario_id=current_user.id,
        detalles=f"Protocolo '{protocol.title}' desactivado.",
        ip_origen=request.client.host if request.client else None,
    )
    return ProtocolResponse.model_validate(protocol)
