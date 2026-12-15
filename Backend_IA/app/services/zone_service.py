"""
Servicio de Lógica de Negocio para Zonas Monitoreadas (RF-15).
"""
import math
from typing import Optional
from fastapi import HTTPException, status
from sqlalchemy.orm import Session

from app.models.user import User
from app.schemas.zone import ZoneCreate, ZoneUpdate, ZoneResponse, ZoneListResponse
from app.repositories.zone_repository import ZoneRepository
from app.services.audit_service import AuditService


class ZoneService:
    def __init__(self, db: Session):
        self.db = db
        self.repo = ZoneRepository(db)

    def list_zones(
        self,
        page: int = 1,
        size: int = 20,
        is_active: Optional[bool] = None,
    ) -> ZoneListResponse:
        page = max(1, page)
        size = max(1, min(100, size))
        skip = (page - 1) * size
        items, total = self.repo.get_paginated(skip=skip, limit=size, is_active=is_active)
        pages = math.ceil(total / size) if total > 0 else 1
        return ZoneListResponse(
            items=[ZoneResponse.model_validate(z) for z in items],
            total=total,
            page=page,
            size=size,
            pages=pages,
        )

    def get_by_id(self, zone_id: int) -> ZoneResponse:
        zone = self.repo.get_by_id(zone_id)
        if not zone:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Zona con ID {zone_id} no encontrada.",
            )
        return ZoneResponse.model_validate(zone)

    def create_zone(self, zone_in: ZoneCreate, current_user: User, client_ip: Optional[str] = None) -> ZoneResponse:
        if self.repo.get_by_name(zone_in.name):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Ya existe una zona registrada con el nombre '{zone_in.name}'.",
            )
        new_zone = self.repo.create(zone_in)
        AuditService.log_event(
            accion="CREAR_ZONA",
            entidad="zones",
            entidad_id=new_zone.id,
            usuario_id=current_user.id,
            detalles=f"Zona '{new_zone.name}' creada.",
            ip_origen=client_ip,
        )
        return ZoneResponse.model_validate(new_zone)

    def update_zone(
        self,
        zone_id: int,
        zone_in: ZoneUpdate,
        current_user: User,
        client_ip: Optional[str] = None,
    ) -> ZoneResponse:
        zone = self.repo.get_by_id(zone_id)
        if not zone:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Zona con ID {zone_id} no encontrada.",
            )
        if zone_in.name and zone_in.name != zone.name:
            existing = self.repo.get_by_name(zone_in.name)
            if existing and existing.id != zone.id:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail=f"Ya existe otra zona con el nombre '{zone_in.name}'.",
                )
        updated = self.repo.update(zone, zone_in)
        AuditService.log_event(
            accion="ACTUALIZAR_ZONA",
            entidad="zones",
            entidad_id=updated.id,
            usuario_id=current_user.id,
            detalles=f"Zona '{updated.name}' actualizada.",
            ip_origen=client_ip,
        )
        return ZoneResponse.model_validate(updated)

    def soft_delete_zone(self, zone_id: int, current_user: User, client_ip: Optional[str] = None) -> ZoneResponse:
        zone = self.repo.get_by_id(zone_id)
        if not zone:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Zona con ID {zone_id} no encontrada.",
            )
        deleted = self.repo.soft_delete(zone)
        AuditService.log_event(
            accion="DESACTIVAR_ZONA",
            entidad="zones",
            entidad_id=deleted.id,
            usuario_id=current_user.id,
            detalles=f"Zona '{deleted.name}' desactivada.",
            ip_origen=client_ip,
        )
        return ZoneResponse.model_validate(deleted)
