"""
Repositorio para operaciones de base de datos sobre la entidad Camera (`cameras` en Vigía).
"""
from datetime import datetime, timezone
from typing import Optional, List, Tuple
from sqlalchemy.orm import Session
from app.models.camera import Camera
from app.models.enums import ConnectionStatus
from app.schemas.camera import CameraCreate, CameraUpdate


class CameraRepository:
    def __init__(self, db: Session):
        self.db = db

    def get_by_id(self, camera_id: int) -> Optional[Camera]:
        return self.db.query(Camera).filter(Camera.id == camera_id).first()

    def get_by_name(self, name: str) -> Optional[Camera]:
        return self.db.query(Camera).filter(Camera.name == name.strip()).first()

    def get_paginated(
        self,
        skip: int = 0,
        limit: int = 20,
        is_active: Optional[bool] = None,
        status: Optional[ConnectionStatus] = None,
        zone_id: Optional[int] = None,
    ) -> Tuple[List[Camera], int]:
        query = self.db.query(Camera)
        if is_active is not None:
            query = query.filter(Camera.is_active == is_active)
        if status is not None:
            query = query.filter(Camera.status == status)
        if zone_id is not None:
            query = query.filter(Camera.zone_id == zone_id)

        total = query.count()
        cameras = query.order_by(Camera.id.asc()).offset(skip).limit(limit).all()
        return cameras, total

    def create(self, camera_in: CameraCreate) -> Camera:
        camera = Camera(
            zone_id=camera_in.zone_id,
            name=camera_in.name.strip(),
            source_type=camera_in.source_type,
            source=camera_in.source.strip(),
            fps=camera_in.fps,
            captures_audio=camera_in.captures_audio,
            status=ConnectionStatus.DISCONNECTED,
            is_active=camera_in.is_active,
        )
        self.db.add(camera)
        self.db.commit()
        self.db.refresh(camera)
        return camera

    def update(self, camera: Camera, camera_in: CameraUpdate) -> Camera:
        if camera_in.zone_id is not None:
            camera.zone_id = camera_in.zone_id
        if camera_in.name is not None:
            camera.name = camera_in.name.strip()
        if camera_in.source_type is not None:
            camera.source_type = camera_in.source_type
        if camera_in.source is not None:
            camera.source = camera_in.source.strip()
        if camera_in.fps is not None:
            camera.fps = camera_in.fps
        if camera_in.captures_audio is not None:
            camera.captures_audio = camera_in.captures_audio
        if camera_in.is_active is not None:
            camera.is_active = camera_in.is_active
            camera.deleted_at = None if camera_in.is_active else datetime.now(timezone.utc)

        self.db.commit()
        self.db.refresh(camera)
        return camera

    def update_status(self, camera_id: int, status: ConnectionStatus) -> Optional[Camera]:
        camera = self.get_by_id(camera_id)
        if camera:
            camera.status = status
            self.db.commit()
            self.db.refresh(camera)
        return camera

    def soft_delete(self, camera: Camera) -> Camera:
        """Borrado lógico: is_active=False, status='disconnected', deleted_at=now()."""
        camera.is_active = False
        camera.status = ConnectionStatus.DISCONNECTED
        camera.deleted_at = datetime.now(timezone.utc)
        self.db.commit()
        self.db.refresh(camera)
        return camera
