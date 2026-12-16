"""
Servicio de Lógica de Negocio para Administración y Monitoreo de Cámaras en Vigía.
"""
import math
import os
from typing import Optional
from fastapi import HTTPException, status
from sqlalchemy.orm import Session

from app.models.user import User
from app.models.enums import ConnectionStatus
from app.schemas.camera import (
    CameraCreate,
    CameraUpdate,
    CameraResponse,
    CameraListResponse,
    CameraStatusResponse,
    mask_rtsp_credentials,
)
from app.repositories.camera_repository import CameraRepository
from app.repositories.zone_repository import ZoneRepository
from app.services.audit_service import AuditService
from app.cameras.camera_manager import camera_manager


class CameraService:
    def __init__(self, db: Session):
        self.db = db
        self.repo = CameraRepository(db)
        self.zone_repo = ZoneRepository(db)

    def list_cameras(
        self,
        page: int = 1,
        size: int = 20,
        is_active: Optional[bool] = None,
        status_filter: Optional[ConnectionStatus] = None,
        zone_id: Optional[int] = None,
        is_admin: bool = False,
    ) -> CameraListResponse:
        page = max(1, page)
        size = max(1, min(100, size))
        skip = (page - 1) * size

        items, total = self.repo.get_paginated(
            skip=skip,
            limit=size,
            is_active=is_active,
            status=status_filter,
            zone_id=zone_id,
        )
        pages = math.ceil(total / size) if total > 0 else 1

        formatted = []
        for cam in items:
            cam_dict = CameraResponse.model_validate(cam)
            if not is_admin:
                cam_dict.source = mask_rtsp_credentials(cam_dict.source)
            formatted.append(cam_dict)

        return CameraListResponse(
            items=formatted,
            total=total,
            page=page,
            size=size,
            pages=pages,
        )

    def get_by_id(self, camera_id: int, is_admin: bool = False) -> CameraResponse:
        camera = self.repo.get_by_id(camera_id)
        if not camera:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Cámara con ID {camera_id} no encontrada.",
            )
        cam_res = CameraResponse.model_validate(camera)
        if not is_admin:
            cam_res.source = mask_rtsp_credentials(cam_res.source)
        return cam_res

    def create_camera(self, camera_in: CameraCreate, current_user: User, client_ip: Optional[str] = None) -> CameraResponse:
        zone = self.zone_repo.get_by_id(camera_in.zone_id)
        if not zone or not zone.is_active:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Zona con ID {camera_in.zone_id} no encontrada o inactiva.",
            )

        if self.repo.get_by_name(camera_in.name):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Ya existe una cámara registrada con el nombre '{camera_in.name}'.",
            )

        new_cam = self.repo.create(camera_in)

        AuditService.log_event(
            accion="CREAR_CAMARA",
            entidad="cameras",
            entidad_id=new_cam.id,
            usuario_id=current_user.id,
            detalles=f"Cámara '{new_cam.name}' registrada en zona {new_cam.zone_id} ({new_cam.source_type.value}).",
            ip_origen=client_ip,
        )
        return CameraResponse.model_validate(new_cam)

    def update_camera(
        self,
        camera_id: int,
        camera_in: CameraUpdate,
        current_user: User,
        client_ip: Optional[str] = None,
    ) -> CameraResponse:
        camera = self.repo.get_by_id(camera_id)
        if not camera:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Cámara con ID {camera_id} no encontrada.",
            )

        if camera_in.zone_id is not None:
            zone = self.zone_repo.get_by_id(camera_in.zone_id)
            if not zone or not zone.is_active:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND,
                    detail=f"Zona con ID {camera_in.zone_id} no encontrada o inactiva.",
                )

        if camera_in.name and camera_in.name != camera.name:
            existing = self.repo.get_by_name(camera_in.name)
            if existing and existing.id != camera.id:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail=f"Ya existe otra cámara con el nombre '{camera_in.name}'.",
                )

        updated_cam = self.repo.update(camera, camera_in)

        AuditService.log_event(
            accion="ACTUALIZAR_CAMARA",
            entidad="cameras",
            entidad_id=updated_cam.id,
            usuario_id=current_user.id,
            detalles=f"Cámara '{updated_cam.name}' actualizada.",
            ip_origen=client_ip,
        )
        return CameraResponse.model_validate(updated_cam)

    def soft_delete_camera(
        self,
        camera_id: int,
        current_user: User,
        client_ip: Optional[str] = None,
    ) -> CameraResponse:
        camera = self.repo.get_by_id(camera_id)
        if not camera:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Cámara con ID {camera_id} no encontrada.",
            )

        camera_manager.stop_camera(camera_id)
        deleted_cam = self.repo.soft_delete(camera)

        AuditService.log_event(
            accion="DESACTIVAR_CAMARA",
            entidad="cameras",
            entidad_id=deleted_cam.id,
            usuario_id=current_user.id,
            detalles=f"Cámara '{deleted_cam.name}' desactivada.",
            ip_origen=client_ip,
        )
        return CameraResponse.model_validate(deleted_cam)

    def start_camera(
        self,
        camera_id: int,
        current_user: User,
        client_ip: Optional[str] = None,
    ) -> CameraStatusResponse:
        camera = self.repo.get_by_id(camera_id)
        if not camera:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Cámara con ID {camera_id} no encontrada.",
            )

        if not camera.is_active:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"La cámara '{camera.name}' está desactivada. Actívela antes de iniciar captura.",
            )

        processor = camera_manager.start_camera(
            camera_id=camera.id,
            source=camera.source,
            source_type=camera.source_type,
            target_fps=camera.fps,
        )

        # Si el análisis de IA ya estaba habilitado para esta cámara, reconectar el callback
        from app.ai.pipeline import ai_pipeline
        if ai_pipeline.is_camera_enabled(camera.id):
            from app.services.incident_service import IncidentService
            db_bind = self.db.get_bind()

            def _auto_ai_callback(frame, cid):
                analysis = ai_pipeline.process_frame(frame, camera_id=cid)
                if analysis.senales_riesgo:
                    IncidentService.process_ai_signals_for_camera(
                        db_bind=db_bind,
                        camera_id=cid,
                        frame=frame,
                        analysis=analysis,
                    )
                return analysis

            processor.clear_ai_callbacks()
            processor.register_ai_callback(_auto_ai_callback)

        AuditService.log_event(
            accion="INICIAR_CAPTURA_CAMARA",
            entidad="cameras",
            entidad_id=camera.id,
            usuario_id=current_user.id,
            detalles=f"Captura de video iniciada para cámara '{camera.name}'.",
            ip_origen=client_ip,
        )
        return self.get_status(camera_id)

    def stop_camera(
        self,
        camera_id: int,
        current_user: User,
        client_ip: Optional[str] = None,
    ) -> CameraStatusResponse:
        camera = self.repo.get_by_id(camera_id)
        if not camera:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Cámara con ID {camera_id} no encontrada.",
            )

        camera_manager.stop_camera(camera_id)

        AuditService.log_event(
            accion="DETENER_CAPTURA_CAMARA",
            entidad="cameras",
            entidad_id=camera.id,
            usuario_id=current_user.id,
            detalles=f"Captura de video detenida para cámara '{camera.name}'.",
            ip_origen=client_ip,
        )
        return self.get_status(camera_id)

    def get_status(self, camera_id: int) -> CameraStatusResponse:
        camera = self.repo.get_by_id(camera_id)
        if not camera:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Cámara con ID {camera_id} no encontrada.",
            )

        telemetry = camera_manager.get_status(camera_id)

        return CameraStatusResponse(
            id=camera.id,
            name=camera.name,
            status=telemetry["status"],
            is_active=camera.is_active,
            fps_actual=telemetry["fps_actual"],
            latencia_ms=telemetry["latencia_ms"],
            frames_procesados=telemetry["frames_procesados"],
            reconexiones=telemetry["reconexiones"],
            captura_activa=telemetry["captura_activa"],
            ultimo_error=telemetry["ultimo_error"],
        )

    @staticmethod
    def start_mp4_test_stream(video_path: str, fps: int = 15) -> CameraStatusResponse:
        """Inicia una cámara virtual en memoria (ID=-1) para probar streams MP4 locales sin alterar video_source_type."""
        if not os.path.exists(video_path):
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail=f"Archivo MP4 de prueba no encontrado: '{video_path}'.",
            )
        camera_manager.start_camera(
            camera_id=-1,
            source=video_path,
            source_type="mp4",
            target_fps=fps,
        )
        telemetry = camera_manager.get_status(-1)
        return CameraStatusResponse(
            id=-1,
            name="MP4 Test Stream",
            status=telemetry["status"],
            is_active=True,
            fps_actual=telemetry["fps_actual"],
            latencia_ms=telemetry["latencia_ms"],
            frames_procesados=telemetry["frames_procesados"],
            reconexiones=telemetry["reconexiones"],
            captura_activa=telemetry["captura_activa"],
            ultimo_error=telemetry["ultimo_error"],
        )
