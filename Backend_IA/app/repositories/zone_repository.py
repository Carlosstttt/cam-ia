"""
Repositorio para la tabla `zones` de Vigía.
"""
from datetime import datetime, timezone
from typing import Optional, List, Tuple
from sqlalchemy.orm import Session
from app.models.zone import Zone
from app.schemas.zone import ZoneCreate, ZoneUpdate


class ZoneRepository:
    def __init__(self, db: Session):
        self.db = db

    def get_by_id(self, zone_id: int) -> Optional[Zone]:
        return self.db.query(Zone).filter(Zone.id == zone_id).first()

    def get_by_name(self, name: str) -> Optional[Zone]:
        return self.db.query(Zone).filter(Zone.name == name.strip()).first()

    def get_paginated(
        self,
        skip: int = 0,
        limit: int = 20,
        is_active: Optional[bool] = None,
    ) -> Tuple[List[Zone], int]:
        query = self.db.query(Zone)
        if is_active is not None:
            query = query.filter(Zone.is_active == is_active)

        total = query.count()
        zones = query.order_by(Zone.id.asc()).offset(skip).limit(limit).all()
        return zones, total

    def create(self, zone_in: ZoneCreate) -> Zone:
        zone = Zone(
            name=zone_in.name.strip(),
            description=zone_in.description.strip() if zone_in.description else None,
            is_active=zone_in.is_active,
        )
        self.db.add(zone)
        self.db.commit()
        self.db.refresh(zone)
        return zone

    def update(self, zone: Zone, zone_in: ZoneUpdate) -> Zone:
        if zone_in.name is not None:
            zone.name = zone_in.name.strip()
        if zone_in.description is not None:
            zone.description = zone_in.description.strip()
        if zone_in.is_active is not None:
            zone.is_active = zone_in.is_active
            zone.deleted_at = None if zone_in.is_active else datetime.now(timezone.utc)

        self.db.commit()
        self.db.refresh(zone)
        return zone

    def soft_delete(self, zone: Zone) -> Zone:
        zone.is_active = False
        zone.deleted_at = datetime.now(timezone.utc)
        self.db.commit()
        self.db.refresh(zone)
        return zone
