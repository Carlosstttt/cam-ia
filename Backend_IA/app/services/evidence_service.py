"""
Servicio de Almacenamiento Seguro, Captura y Retención de Evidencias Forenses (Vigía).
RF-06, RNF-10, RNF-12.
"""
import os
import time
from datetime import datetime, timedelta, timezone
from typing import List, Optional
import cv2
import numpy as np
from fastapi import HTTPException, status
from sqlalchemy.orm import Session

from app.core.config import settings
from app.models.evidence import Evidence
from app.models.enums import EvidenceType
from app.repositories.evidence_repository import EvidenceRepository
from app.schemas.evidence import EvidenceCleanupResponse
from app.services.audit_service import AuditService


class EvidenceService:
    @staticmethod
    def ensure_dirs():
        os.makedirs(settings.STORAGE_DIR, exist_ok=True)
        os.makedirs(settings.EVIDENCES_IMAGES_DIR, exist_ok=True)
        os.makedirs(settings.EVIDENCES_VIDEOS_DIR, exist_ok=True)
        os.makedirs(settings.EVIDENCES_AUDIO_DIR, exist_ok=True)

    @classmethod
    def save_image_evidence(
        cls,
        db: Session,
        incident_id: int,
        frame: Optional[np.ndarray] = None,
        label: str = "EVIDENCIA VIGIA",
    ) -> Evidence:
        """Guarda una captura JPEG en almacenamiento privado y la registra en `evidence`."""
        cls.ensure_dirs()
        ts = int(time.time() * 1000)
        filename = f"inc_{incident_id}_{ts}.jpg"
        rel_path = os.path.join(settings.EVIDENCES_IMAGES_DIR, filename).replace("\\", "/")

        if frame is None:
            img = np.zeros((360, 640, 3), dtype=np.uint8)
            cv2.putText(img, label, (40, 170), cv2.FONT_HERSHEY_SIMPLEX, 0.9, (0, 200, 255), 2, cv2.LINE_AA)
            cv2.putText(img, datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M:%S UTC"), (40, 220), cv2.FONT_HERSHEY_SIMPLEX, 0.6, (255, 255, 255), 1, cv2.LINE_AA)
            frame_to_save = img
        else:
            frame_to_save = frame

        cv2.imwrite(rel_path, frame_to_save, [cv2.IMWRITE_JPEG_QUALITY, 90])
        return EvidenceRepository(db).create(
            incident_id=incident_id,
            evidence_type=EvidenceType.IMAGEN if hasattr(EvidenceType, "IMAGEN") else EvidenceType.IMAGE,
            file_path=rel_path,
        )

    @classmethod
    def save_video_clip_evidence(
        cls,
        db: Session,
        incident_id: int,
        frames: List[np.ndarray],
        fps: int = 15,
    ) -> Optional[Evidence]:
        """Genera un clip MP4 a partir de los fotogramas recientes y lo registra en `evidence`."""
        if not frames:
            return None

        cls.ensure_dirs()
        ts = int(time.time() * 1000)
        filename = f"inc_{incident_id}_{ts}.mp4"
        rel_path = os.path.join(settings.EVIDENCES_VIDEOS_DIR, filename).replace("\\", "/")

        h, w = frames[0].shape[:2]
        fourcc = cv2.VideoWriter_fourcc(*"mp4v")
        writer = cv2.VideoWriter(rel_path, fourcc, float(max(1, fps)), (w, h))
        try:
            for f in frames:
                if f.shape[:2] != (h, w):
                    f = cv2.resize(f, (w, h))
                writer.write(f)
        finally:
            writer.release()

        if not os.path.exists(rel_path) or os.path.getsize(rel_path) == 0:
            return None

        return EvidenceRepository(db).create(
            incident_id=incident_id,
            evidence_type=EvidenceType.VIDEO,
            file_path=rel_path,
        )

    @staticmethod
    def get_safe_file_path(evidence: Evidence) -> str:
        """Valida que la ruta de evidencia exista y no escape del directorio privado STORAGE_DIR."""
        storage_root = os.path.abspath(settings.STORAGE_DIR)
        target_path = os.path.abspath(evidence.file_path)

        if not target_path.startswith(storage_root + os.sep) and target_path != storage_root:
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Ruta de archivo de evidencia fuera del almacenamiento autorizado.",
            )
        if not os.path.exists(target_path):
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Archivo físico de evidencia no encontrado en almacenamiento.",
            )
        return target_path

    @staticmethod
    def cleanup_expired_evidence(db: Session, retention_days: Optional[int] = None) -> EvidenceCleanupResponse:
        """Elimina evidencias físicas y registros más antiguos que retention_days."""
        days = retention_days if retention_days is not None else settings.EVIDENCE_RETENTION_DAYS
        cutoff = datetime.now(timezone.utc) - timedelta(days=days)
        repo = EvidenceRepository(db)
        expired = repo.get_older_than(cutoff)

        deleted_records = 0
        deleted_files = 0
        freed_bytes = 0
        storage_root = os.path.abspath(settings.STORAGE_DIR)

        for ev in expired:
            abs_path = os.path.abspath(ev.file_path)
            if abs_path.startswith(storage_root + os.sep) and os.path.exists(abs_path):
                try:
                    freed_bytes += os.path.getsize(abs_path)
                    os.remove(abs_path)
                    deleted_files += 1
                except Exception as exc:
                    AuditService.log_event(
                        accion="EVIDENCE_CLEANUP_ERROR",
                        entidad="evidence",
                        entidad_id=ev.id,
                        detalles=f"No se pudo borrar {abs_path}: {exc}",
                    )
            repo.delete(ev)
            deleted_records += 1

        AuditService.log_event(
            accion="EVIDENCE_RETENTION_CLEANUP",
            entidad="evidence",
            detalles=f"retention_days={days} records={deleted_records} files={deleted_files} freed_bytes={freed_bytes}",
        )
        return EvidenceCleanupResponse(
            retention_days=days,
            deleted_records=deleted_records,
            deleted_files=deleted_files,
            freed_bytes=freed_bytes,
        )
