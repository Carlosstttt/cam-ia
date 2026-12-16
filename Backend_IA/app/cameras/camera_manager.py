"""
Administrador Centralizado de Flujos de Cámaras (CameraManager) — Vigía.
"""
from typing import Dict, Optional, Generator, Union
import time
import cv2
import numpy as np

from app.core.config import settings
from app.models.enums import ConnectionStatus, VideoSourceType
from app.cameras.stream_processor import StreamProcessor
from app.core.database import SessionLocal
from app.repositories.camera_repository import CameraRepository
from app.websockets.manager import ws_manager


class CameraManager:
    _instance = None

    def __new__(cls):
        if cls._instance is None:
            cls._instance = super(CameraManager, cls).__new__(cls)
            cls._instance._processors: Dict[int, StreamProcessor] = {}
        return cls._instance

    def _update_db_status(self, camera_id: int, status: ConnectionStatus, error: Optional[str] = None):
        """Sincroniza el estado en vivo con PostgreSQL y emite evento por WebSocket."""
        ws_manager.broadcast_camera_event_sync(
            camera_id,
            {
                "event": "camera_status_changed",
                "status": status.value,
                "error": error,
            },
        )
        if camera_id <= 0:
            return
        try:
            with SessionLocal() as db:
                repo = CameraRepository(db)
                repo.update_status(camera_id, status)
        except Exception:
            pass

    def start_camera(
        self,
        camera_id: int,
        source: str,
        source_type: Union[VideoSourceType, str],
        target_fps: int = 15,
    ) -> StreamProcessor:
        """Inicia o reinicia el procesador de video para una cámara o flujo de prueba MP4."""
        if camera_id in self._processors:
            processor = self._processors[camera_id]
            if processor._running:
                return processor
            processor.stop()

        processor = StreamProcessor(
            camera_id=camera_id,
            source=source,
            source_type=source_type,
            target_fps=target_fps,
            status_callback=self._update_db_status,
        )
        self._processors[camera_id] = processor
        processor.start()
        return processor

    def stop_camera(self, camera_id: int) -> bool:
        if camera_id in self._processors:
            self._processors[camera_id].stop()
            self._update_db_status(camera_id, ConnectionStatus.DISCONNECTED)
            del self._processors[camera_id]
            return True
        return False

    def stop_all(self):
        for camera_id in list(self._processors.keys()):
            self.stop_camera(camera_id)

    def get_processor(self, camera_id: int) -> Optional[StreamProcessor]:
        return self._processors.get(camera_id)

    def get_status(self, camera_id: int) -> dict:
        processor = self._processors.get(camera_id)
        if processor:
            return processor.get_telemetry()
        return {
            "status": ConnectionStatus.DISCONNECTED,
            "fps_actual": 0.0,
            "latencia_ms": 0.0,
            "frames_procesados": 0,
            "reconexiones": 0,
            "captura_activa": False,
            "ultimo_error": None,
        }

    def generate_placeholder_frame(self, text: str = "SIN SENAL") -> bytes:
        w = max(320, int(settings.STREAM_FRAME_WIDTH))
        h = max(240, int(settings.STREAM_FRAME_HEIGHT))
        img = np.zeros((h, w, 3), dtype=np.uint8)
        font = cv2.FONT_HERSHEY_SIMPLEX
        cv2.putText(img, text, (int(w * 0.28), int(h * 0.5)), font, 1.0, (0, 0, 255), 2, cv2.LINE_AA)
        cv2.putText(img, time.strftime("%Y-%m-%d %H:%M:%S"), (int(w * 0.30), int(h * 0.6)), font, 0.65, (255, 255, 255), 1, cv2.LINE_AA)
        quality = max(60, min(85, int(settings.STREAM_JPEG_QUALITY)))
        _, buffer = cv2.imencode('.jpg', img, [cv2.IMWRITE_JPEG_QUALITY, quality])
        return buffer.tobytes()

    def generate_mjpeg_stream(self, camera_id: int, max_frames: Optional[int] = None) -> Generator[bytes, None, None]:
        frames_sent = 0
        last_seq = -1
        last_sent_ts = 0.0

        while True:
            if max_frames is not None and frames_sent >= max_frames:
                break

            processor = self._processors.get(camera_id)
            if processor and processor._running:
                frame_bytes, seq = processor.get_last_frame_with_seq()
                if frame_bytes is None:
                    frame_bytes = self.generate_placeholder_frame("CONECTANDO...")
                elif seq == last_seq and (time.time() - last_sent_ts) < 0.25:
                    time.sleep(0.015)
                    continue
                else:
                    last_seq = seq
                sleep_interval = max(0.015, min(0.06, processor.frame_delay * 0.6))
            else:
                frame_bytes = self.generate_placeholder_frame("CAMARA INACTIVA")
                sleep_interval = 0.25

            yield (
                b"--frame\r\n"
                b"Content-Type: image/jpeg\r\n\r\n" + frame_bytes + b"\r\n"
            )
            frames_sent += 1
            last_sent_ts = time.time()
            time.sleep(sleep_interval)


camera_manager = CameraManager()
