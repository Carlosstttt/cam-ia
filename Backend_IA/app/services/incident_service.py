"""
Servicio de Lógica de Negocio para Incidentes, Alarmas Automáticas,
Silenciado, Revisión Humana y Flujo IA -> PostgreSQL (Vigía).
"""
import math
import threading
import time
from datetime import datetime
from typing import Optional, Dict, Tuple, List
import numpy as np
from fastapi import HTTPException, status
from sqlalchemy.orm import Session, sessionmaker

from app.core.config import settings
from app.models.user import User
from app.models.incident import Incident
from app.models.incident_category import IncidentCategory
from app.models.enums import ReviewStatus
from app.schemas.incident import (
    IncidentSimulateRequest,
    IncidentReviewRequest,
    IncidentResponse,
    IncidentListResponse,
)
from app.schemas.evidence import EvidenceResponse
from app.schemas.ai import FrameAnalysisResult
from app.repositories.incident_repository import IncidentRepository
from app.repositories.camera_repository import CameraRepository
from app.services.evidence_service import EvidenceService
from app.services.siren_service import SirenService
from app.services.audit_service import AuditService
from app.notifications.email_service import EmailNotificationService
from app.websockets.manager import ws_manager
from app.workers.background_worker import background_worker
from app.cameras.camera_manager import camera_manager


SIGNAL_TO_CATEGORY_CODE: Dict[str, str] = {
    "Posible agresión": "PHYSICAL_ASSAULT",
    "Agresión armada": "ARMED_ASSAULT",
    "Arma detectada": "WEAPON_DETECTED",
    "Caída": "ACCIDENTAL_FALL",
    "Persona inmóvil": "ACCIDENTAL_FALL",
    "Movimiento brusco": "SUSPICIOUS_BEHAVIOR",
    "Posible solicitud de auxilio": "SUSPICIOUS_BEHAVIOR",
}

_cooldown_lock = threading.Lock()
_last_alert_time: Dict[Tuple[int, int], float] = {}
_first_seen_time: Dict[Tuple[int, int], float] = {}
_last_seen_time: Dict[Tuple[int, int], float] = {}


def _to_incident_response(inc: Incident) -> IncidentResponse:
    return IncidentResponse(
        id=inc.id,
        camera_id=inc.camera_id,
        category_id=inc.category_id,
        confidence=inc.confidence,
        occurred_at=inc.occurred_at,
        alarm_active=inc.alarm_active,
        silenced_by=inc.silenced_by,
        silenced_at=inc.silenced_at,
        review_status=inc.review_status,
        reviewed_by=inc.reviewed_by,
        reviewed_at=inc.reviewed_at,
        created_at=inc.created_at,
        updated_at=inc.updated_at,
        camera_name=inc.camera.name if inc.camera else None,
        zone_id=inc.camera.zone_id if inc.camera else None,
        category_code=inc.category.code if inc.category else None,
        category_name=inc.category.name if inc.category else None,
        severity_level=inc.category.severity_level if inc.category else None,
        evidences=[EvidenceResponse.model_validate(e) for e in (inc.evidences or [])],
    )


def _dispatch_emails_task(
    db_bind,
    incident_id: int,
    category_name: str,
    severity: str,
    camera_name: str,
    confidence: float,
    occurred_at_str: str,
):
    """Tarea asíncrona para envío de correos sin bloquear peticiones HTTP ni video."""
    SessionFactory = sessionmaker(autocommit=False, autoflush=False, bind=db_bind)
    with SessionFactory() as worker_db:
        try:
            EmailNotificationService.notify_incident(
                db=worker_db,
                incident_id=incident_id,
                category_name=category_name,
                severity=severity,
                camera_name=camera_name,
                confidence=confidence,
                occurred_at_str=occurred_at_str,
            )
        except Exception as exc:
            AuditService.log_event(
                accion="WORKER_EMAIL_ERROR",
                entidad="notifications",
                entidad_id=incident_id,
                detalles=f"Error en worker de correo: {exc}",
            )


class IncidentService:
    def __init__(self, db: Session):
        self.db = db
        self.repo = IncidentRepository(db)
        self.camera_repo = CameraRepository(db)

    def list_incidents(
        self,
        page: int = 1,
        size: int = 20,
        camera_id: Optional[int] = None,
        zone_id: Optional[int] = None,
        category_id: Optional[int] = None,
        review_status: Optional[ReviewStatus] = None,
        alarm_active: Optional[bool] = None,
        start_date: Optional[datetime] = None,
        end_date: Optional[datetime] = None,
    ) -> IncidentListResponse:
        page = max(1, page)
        size = max(1, min(100, size))
        skip = (page - 1) * size
        items, total = self.repo.get_paginated(
            skip=skip,
            limit=size,
            camera_id=camera_id,
            zone_id=zone_id,
            category_id=category_id,
            review_status=review_status,
            alarm_active=alarm_active,
            start_date=start_date,
            end_date=end_date,
        )
        pages = math.ceil(total / size) if total > 0 else 1
        return IncidentListResponse(
            items=[_to_incident_response(i) for i in items],
            total=total,
            page=page,
            size=size,
            pages=pages,
        )

    def get_by_id(self, incident_id: int) -> IncidentResponse:
        inc = self.repo.get_by_id(incident_id)
        if not inc:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=f"Incidente {incident_id} no encontrado.")
        return _to_incident_response(inc)

    def register_incident_with_actions(
        self,
        camera_id: int,
        category: IncidentCategory,
        confidence: float,
        review_status: ReviewStatus = ReviewStatus.PENDING,
        frame: Optional[np.ndarray] = None,
        clip_frames: Optional[List[np.ndarray]] = None,
        fps: int = 15,
        dispatch_notifications: bool = True,
    ) -> IncidentResponse:
        """
        Registra el incidente, guarda evidencia en disco, dispara sirenas de la zona,
        despacha correos en segundo plano y emite alerta en tiempo real por WebSocket.
        """
        camera = self.camera_repo.get_by_id(camera_id)
        if not camera:
            raise HTTPException(status_code=404, detail=f"Cámara {camera_id} no encontrada.")

        incident = self.repo.create(
            camera_id=camera.id,
            category_id=category.id,
            confidence=confidence,
            alarm_active=True,
            review_status=review_status,
        )

        # 1. Guardar evidencia de imagen síncronamente (RNF-10)
        label = f"SIMULACRO VIGIA: {category.name}" if review_status == ReviewStatus.SYSTEM_TEST else f"VIGIA: {category.name}"
        EvidenceService.save_image_evidence(self.db, incident.id, frame=frame, label=label)

        # 2. Guardar clip MP4 si existen fotogramas recientes en el búfer
        if clip_frames:
            EvidenceService.save_video_clip_evidence(self.db, incident.id, clip_frames, fps=fps)

        # 3. Activar sirenas de la zona (y sirenas generales)
        SirenService(self.db).trigger_for_zone(camera.zone_id, action="activate")

        # Recargar con evidencias adjuntas
        full_incident = self.repo.get_by_id(incident.id) or incident
        resp = _to_incident_response(full_incident)

        # 4. Emitir alerta en tiempo real por WebSocket (/ws/alerts)
        ws_manager.broadcast_alert_sync({
            "event": "incident_detected",
            "incident_id": resp.id,
            "camera_id": resp.camera_id,
            "camera_name": resp.camera_name,
            "zone_id": resp.zone_id,
            "category_code": resp.category_code,
            "category_name": resp.category_name,
            "severity_level": resp.severity_level.value if resp.severity_level else None,
            "confidence": float(resp.confidence),
            "alarm_active": resp.alarm_active,
            "review_status": resp.review_status.value,
            "occurred_at": resp.occurred_at.isoformat(),
        })

        # 5. Enviar correos por worker asíncrono (solo incidentes reales o si se solicita)
        if dispatch_notifications:
            db_bind = self.db.get_bind()
            background_worker.submit(
                _dispatch_emails_task,
                db_bind,
                resp.id,
                category.name,
                category.severity_level.value,
                camera.name,
                float(resp.confidence),
                resp.occurred_at.isoformat(),
            )

        AuditService.log_event(
            accion="INCIDENT_REGISTERED",
            entidad="incidents",
            entidad_id=resp.id,
            detalles=f"Camara={camera.name} Categoria={category.code} Conf={confidence:.2f} Estado={review_status.value}",
        )
        return resp

    def create_simulated_incident(
        self,
        body: IncidentSimulateRequest,
        current_user: User,
        client_ip: Optional[str] = None,
    ) -> IncidentResponse:
        """Crea un incidente simulado marcado como `system_test` (excluido de estadísticas)."""
        category = (
            self.db.query(IncidentCategory)
            .filter(IncidentCategory.code == body.category_code.strip().upper(), IncidentCategory.is_active.is_(True))
            .first()
        )
        if not category:
            raise HTTPException(status_code=404, detail=f"Categoría '{body.category_code}' no encontrada o inactiva.")

        frame = None
        if body.capture_snapshot:
            processor = camera_manager.get_processor(body.camera_id)
            if processor:
                frame = processor.get_last_raw_frame()

        resp = self.register_incident_with_actions(
            camera_id=body.camera_id,
            category=category,
            confidence=body.confidence,
            review_status=ReviewStatus.SYSTEM_TEST,
            frame=frame,
            dispatch_notifications=False,  # Los simulacros no disparan correos reales de emergencia
        )

        AuditService.log_event(
            accion="SIMULATE_INCIDENT",
            entidad="incidents",
            entidad_id=resp.id,
            usuario_id=current_user.id,
            detalles=f"Simulacro system_test generado por '{current_user.email}'.",
            ip_origen=client_ip,
        )
        return resp

    def silence_alarm(
        self,
        incident_id: int,
        current_user: User,
        client_ip: Optional[str] = None,
    ) -> IncidentResponse:
        """Silencia la alarma web y física de un incidente (RF-12)."""
        inc = self.repo.get_by_id(incident_id)
        if not inc:
            raise HTTPException(status_code=404, detail=f"Incidente {incident_id} no encontrado.")

        updated = self.repo.silence(inc, user_id=current_user.id)

        # Apagar sirenas asociadas a la zona
        if updated.camera:
            SirenService(self.db).trigger_for_zone(updated.camera.zone_id, action="deactivate", user_id=current_user.id)

        resp = _to_incident_response(updated)

        ws_manager.broadcast_alert_sync({
            "event": "alarm_silenced",
            "incident_id": resp.id,
            "alarm_active": resp.alarm_active,
            "silenced_by": resp.silenced_by,
            "silenced_at": resp.silenced_at.isoformat() if resp.silenced_at else None,
        })

        AuditService.log_event(
            accion="SILENCE_ALARM",
            entidad="incidents",
            entidad_id=resp.id,
            usuario_id=current_user.id,
            detalles=f"Alarma de incidente {resp.id} silenciada por '{current_user.email}'.",
            ip_origen=client_ip,
        )
        return resp

    def review_incident(
        self,
        incident_id: int,
        body: IncidentReviewRequest,
        current_user: User,
        client_ip: Optional[str] = None,
    ) -> IncidentResponse:
        """Revisión y reclasificación humana de un incidente (RF-20)."""
        inc = self.repo.get_by_id(incident_id)
        if not inc:
            raise HTTPException(status_code=404, detail=f"Incidente {incident_id} no encontrado.")

        if body.category_id is not None:
            cat = self.db.query(IncidentCategory).filter(IncidentCategory.id == body.category_id).first()
            if not cat:
                raise HTTPException(status_code=404, detail=f"Categoría {body.category_id} no encontrada.")

        updated = self.repo.review(
            inc,
            review_status=body.review_status,
            user_id=current_user.id,
            category_id=body.category_id,
        )
        resp = _to_incident_response(updated)

        ws_manager.broadcast_alert_sync({
            "event": "incident_reviewed",
            "incident_id": resp.id,
            "review_status": resp.review_status.value,
            "reviewed_by": resp.reviewed_by,
            "category_id": resp.category_id,
        })

        AuditService.log_event(
            accion="REVIEW_INCIDENT",
            entidad="incidents",
            entidad_id=resp.id,
            usuario_id=current_user.id,
            detalles=f"Incidente {resp.id} revisado como '{body.review_status.value}' por '{current_user.email}'.",
            ip_origen=client_ip,
        )
        return resp

    @classmethod
    def process_ai_signals_for_camera(
        cls,
        db_bind,
        camera_id: int,
        frame: np.ndarray,
        analysis: FrameAnalysisResult,
    ) -> List[int]:
        """
        Evalúa señales detectadas por IA en una cámara activa aplicando umbral,
        persistencia temporal (`persistence_ms`) y cooldown (`ALERT_COOLDOWN_SECONDS`).
        """
        if not analysis.senales_riesgo:
            return []

        now = time.time()
        created_ids: List[int] = []
        SessionFactory = sessionmaker(autocommit=False, autoflush=False, bind=db_bind)

        with SessionFactory() as db:
            service = cls(db)
            processor = camera_manager.get_processor(camera_id)
            clip_frames = processor.get_recent_frames() if processor else None

            for sig in analysis.senales_riesgo:
                if not sig.detectado:
                    continue
                code = SIGNAL_TO_CATEGORY_CODE.get(sig.tipo)
                if not code:
                    continue

                category = (
                    db.query(IncidentCategory)
                    .filter(IncidentCategory.code == code, IncidentCategory.is_active.is_(True), IncidentCategory.deleted_at.is_(None))
                    .first()
                )
                if not category:
                    continue

                effective_threshold = max(
                    float(category.confidence_threshold),
                    float(settings.CONFIDENCE_THRESHOLD),
                )
                if sig.confianza < effective_threshold:
                    continue

                key = (camera_id, category.id)
                with _cooldown_lock:
                    last_alert = _last_alert_time.get(key, 0.0)
                    if now - last_alert < settings.ALERT_COOLDOWN_SECONDS:
                        continue

                    # Si hubo un hueco > 2.5s sin señal, reiniciar ventana para evitar falsos acumulados
                    prev_seen = _last_seen_time.get(key, 0.0)
                    if prev_seen and (now - prev_seen) > 2.5:
                        _first_seen_time.pop(key, None)
                    _last_seen_time[key] = now

                    first_seen = _first_seen_time.get(key)
                    if first_seen is None:
                        _first_seen_time[key] = now
                        first_seen = now

                    elapsed_ms = (now - first_seen) * 1000.0
                    if elapsed_ms < category.persistence_ms:
                        continue

                    # Confirmado: actualizar cooldown y limpiar ventana
                    _last_alert_time[key] = now
                    _first_seen_time.pop(key, None)
                    _last_seen_time.pop(key, None)

                resp = service.register_incident_with_actions(
                    camera_id=camera_id,
                    category=category,
                    confidence=sig.confianza,
                    review_status=ReviewStatus.PENDING,
                    frame=frame,
                    clip_frames=clip_frames,
                    dispatch_notifications=True,
                )
                created_ids.append(resp.id)

        return created_ids
