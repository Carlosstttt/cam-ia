"""
Repositorio para operaciones de base de datos sobre la tabla `sirens` (Vigía).
"""
from datetime import datetime, timezone
from typing import Optional, List, Tuple
from sqlalchemy import or_
from sqlalchemy.orm import Session
from app.models.siren import Siren
from app.models.enums import ConnectionStatus
from app.schemas.siren import SirenCreate, SirenUpdate


class SirenRepository:
    def __init__(self, db: Session):
        self.db = db

    def get_by_id(self, siren_id: int) -> Optional[Siren]:
        return self.db.query(Siren).filter(Siren.id == siren_id).first()

    def get_by_name(self, name: str) -> Optional[Siren]:
        return self.db.query(Siren).filter(Siren.name == name.strip()).first()

    def get_active_for_zone(self, zone_id: Optional[int]) -> List[Siren]:
        """Obtiene sirenas activas asignadas a la zona o sirenas generales (zone_id IS NULL)."""
        query = self.db.query(Siren).filter(Siren.is_active.is_(True), Siren.deleted_at.is_(None))
        if zone_id is not None:
            query = query.filter(or_(Siren.zone_id == zone_id, Siren.zone_id.is_(None)))
        return query.all()

    def get_paginated(
        self,
        skip: int = 0,
        limit: int = 20,
        zone_id: Optional[int] = None,
        is_active: Optional[bool] = None,
    ) -> Tuple[List[Siren], int]:
        query = self.db.query(Siren)
        if zone_id is not None:
            query = query.filter(Siren.zone_id == zone_id)
        if is_active is not None:
            query = query.filter(Siren.is_active == is_active)

        total = query.count()
        items = query.order_by(Siren.id.asc()).offset(skip).limit(limit).all()
        return items, total

    def create(self, data: SirenCreate) -> Siren:
        siren = Siren(
            zone_id=data.zone_id,
            name=data.name.strip(),
            connection_type=data.connection_type,
            port=data.port.strip() if data.port else None,
            bluetooth_address=data.bluetooth_address.strip() if data.bluetooth_address else None,
            status=ConnectionStatus.DISCONNECTED,
            is_active=data.is_active,
        )
        self.db.add(siren)
        self.db.commit()
        self.db.refresh(siren)
        return siren

    def update(self, siren: Siren, data: SirenUpdate) -> Siren:
        if data.zone_id is not None:
            siren.zone_id = data.zone_id
        if data.name is not None:
            siren.name = data.name.strip()
        if data.connection_type is not None:
            siren.connection_type = data.connection_type
        if data.port is not None:
            siren.port = data.port.strip()
        if data.bluetooth_address is not None:
            siren.bluetooth_address = data.bluetooth_address.strip()
        if data.is_active is not None:
            siren.is_active = data.is_active
            siren.deleted_at = None if data.is_active else datetime.now(timezone.utc)

        self.db.commit()
        self.db.refresh(siren)
        return siren

    def update_status(self, siren: Siren, status: ConnectionStatus) -> Siren:
        siren.status = status
        self.db.commit()
        self.db.refresh(siren)
        return siren

    def soft_delete(self, siren: Siren) -> Siren:
        siren.is_active = False
        siren.status = ConnectionStatus.DISCONNECTED
        siren.deleted_at = datetime.now(timezone.utc)
        self.db.commit()
        self.db.refresh(siren)
        return siren
