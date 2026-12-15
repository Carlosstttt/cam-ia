"""
Endpoints REST para Contactos de Emergencia y Bitácora de Notificaciones (Vigía RF-10, RF-14).
"""
import math
from typing import Optional
from fastapi import APIRouter, Depends, Query, Request, status, HTTPException
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.dependencies.auth import get_current_active_user, require_roles
from app.models.user import User
from app.models.enums import UserRole, ContactType, NotificationStatus
from app.schemas.contact import (
    EmergencyContactCreate,
    EmergencyContactUpdate,
    EmergencyContactResponse,
    EmergencyContactListResponse,
    NotificationResponse,
    NotificationListResponse,
)
from app.repositories.contact_repository import ContactRepository, NotificationRepository
from app.services.audit_service import AuditService

router = APIRouter(tags=["Contactos y Notificaciones"])


@router.get(
    "/api/contacts",
    response_model=EmergencyContactListResponse,
    status_code=status.HTTP_200_OK,
    summary="Listar contactos de emergencia",
    description="Accesible para admin, operator y auditor.",
)
def list_contacts(
    page: int = Query(1, ge=1),
    size: int = Query(20, ge=1, le=100),
    contact_type: Optional[ContactType] = Query(None, alias="type"),
    is_active: Optional[bool] = Query(None),
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db),
) -> EmergencyContactListResponse:
    skip = (page - 1) * size
    items, total = ContactRepository(db).get_paginated(
        skip=skip, limit=size, contact_type=contact_type, is_active=is_active
    )
    pages = math.ceil(total / size) if total > 0 else 1
    return EmergencyContactListResponse(
        items=[EmergencyContactResponse.model_validate(c) for c in items],
        total=total,
        page=page,
        size=size,
        pages=pages,
    )


@router.post(
    "/api/contacts",
    response_model=EmergencyContactResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Registrar contacto de emergencia",
    description="Exclusivo para admin.",
)
def create_contact(
    body: EmergencyContactCreate,
    request: Request,
    current_user: User = Depends(require_roles([UserRole.ADMIN])),
    db: Session = Depends(get_db),
) -> EmergencyContactResponse:
    contact = ContactRepository(db).create(body)
    AuditService.log_event(
        accion="CREAR_CONTACTO_EMERGENCIA",
        entidad="emergency_contacts",
        entidad_id=contact.id,
        usuario_id=current_user.id,
        detalles=f"Contacto '{contact.name}' ({contact.type.value}) creado.",
        ip_origen=request.client.host if request.client else None,
    )
    return EmergencyContactResponse.model_validate(contact)


@router.put(
    "/api/contacts/{contact_id}",
    response_model=EmergencyContactResponse,
    status_code=status.HTTP_200_OK,
    summary="Actualizar contacto de emergencia",
    description="Exclusivo para admin.",
)
def update_contact(
    contact_id: int,
    body: EmergencyContactUpdate,
    request: Request,
    current_user: User = Depends(require_roles([UserRole.ADMIN])),
    db: Session = Depends(get_db),
) -> EmergencyContactResponse:
    repo = ContactRepository(db)
    contact = repo.get_by_id(contact_id)
    if not contact:
        raise HTTPException(status_code=404, detail=f"Contacto {contact_id} no encontrado.")
    updated = repo.update(contact, body)
    AuditService.log_event(
        accion="ACTUALIZAR_CONTACTO_EMERGENCIA",
        entidad="emergency_contacts",
        entidad_id=updated.id,
        usuario_id=current_user.id,
        detalles=f"Contacto '{updated.name}' actualizado.",
        ip_origen=request.client.host if request.client else None,
    )
    return EmergencyContactResponse.model_validate(updated)


@router.delete(
    "/api/contacts/{contact_id}",
    response_model=EmergencyContactResponse,
    status_code=status.HTTP_200_OK,
    summary="Desactivar contacto de emergencia (borrado lógico)",
    description="Exclusivo para admin.",
)
def delete_contact(
    contact_id: int,
    request: Request,
    current_user: User = Depends(require_roles([UserRole.ADMIN])),
    db: Session = Depends(get_db),
) -> EmergencyContactResponse:
    repo = ContactRepository(db)
    contact = repo.get_by_id(contact_id)
    if not contact:
        raise HTTPException(status_code=404, detail=f"Contacto {contact_id} no encontrado.")
    deleted = repo.soft_delete(contact)
    AuditService.log_event(
        accion="DESACTIVAR_CONTACTO_EMERGENCIA",
        entidad="emergency_contacts",
        entidad_id=deleted.id,
        usuario_id=current_user.id,
        detalles=f"Contacto '{deleted.name}' desactivado.",
        ip_origen=request.client.host if request.client else None,
    )
    return EmergencyContactResponse.model_validate(deleted)


@router.get(
    "/api/notifications",
    response_model=NotificationListResponse,
    status_code=status.HTTP_200_OK,
    summary="Consultar bitácora de envíos de correo",
    description="Accesible para admin, operator y auditor.",
)
def list_notifications(
    page: int = Query(1, ge=1),
    size: int = Query(20, ge=1, le=100),
    incident_id: Optional[int] = Query(None),
    status_filter: Optional[NotificationStatus] = Query(None, alias="status"),
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db),
) -> NotificationListResponse:
    skip = (page - 1) * size
    items, total = NotificationRepository(db).get_paginated(
        skip=skip, limit=size, incident_id=incident_id, status=status_filter
    )
    pages = math.ceil(total / size) if total > 0 else 1
    return NotificationListResponse(
        items=[NotificationResponse.model_validate(n) for n in items],
        total=total,
        page=page,
        size=size,
        pages=pages,
    )
