"""
Procesador de Flujos de Video en Segundo Plano con OpenCV (Vigía).
Soporta:
- webcam y rtsp (persistidos en BD según video_source_type)
- modo de prueba local 'mp4' en memoria sin alterar el enum de BD
Estados según connection_status: online, reconnecting, disconnected.
"""
import os
import time
import threading
from collections import deque
from typing import Optional, Callable, Any, Union, List
import cv2
import numpy as np

from app.models.enums import ConnectionStatus, VideoSourceType
from app.services.audit_service import AuditService


class StreamProcessor:
    def __init__(
        self,
        camera_id: int,
        source: str,
        source_type: Union[VideoSourceType, str],
        target_fps: int = 15,
        status_callback: Optional[Callable[[int, ConnectionStatus, Optional[str]], None]] = None,
    ):
        self.camera_id = camera_id
        self.source = source
        self.source_type = source_type.value if isinstance(source_type, VideoSourceType) else str(source_type).lower()
        self.target_fps = max(1, min(60, target_fps))
        self.frame_delay = 1.0 / self.target_fps
        self.status_callback = status_callback

        self._running = False
        self._thread: Optional[threading.Thread] = None
        self._lock = threading.Lock()

        # Telemetría en memoria
        self.status: ConnectionStatus = ConnectionStatus.DISCONNECTED
        self.fps_actual: float = 0.0
        self.latencia_ms: float = 0.0
        self.frames_procesados: int = 0
        self.reconexiones: int = 0
        self.ultimo_error: Optional[str] = None

        self._last_raw_frame: Optional[np.ndarray] = None
        self._last_jpeg_bytes: Optional[bytes] = None
        self._frame_buffer: deque[np.ndarray] = deque(maxlen=max(15, self.target_fps * 5))
        self._ai_callbacks: list[Callable[[np.ndarray, int], Any]] = []

        self.max_retries = 5
        self.retry_delay = 2.0

    def _set_status(self, nuevo_estado: ConnectionStatus, error: Optional[str] = None):
        self.status = nuevo_estado
        self.ultimo_error = error
        if error:
            AuditService.log_event(
                accion="CAMERA_CONNECTION_EVENT",
                entidad="cameras",
                entidad_id=self.camera_id,
                detalles=f"Estado={nuevo_estado.value} | {error}",
            )
        if self.status_callback:
            try:
                self.status_callback(self.camera_id, nuevo_estado, error)
            except Exception:
                pass

    def _open_capture(self) -> Optional[cv2.VideoCapture]:
        """Abre la captura de OpenCV según el tipo de fuente (webcam, rtsp o mp4 de prueba)."""
        try:
            if self.source_type == VideoSourceType.WEBCAM.value:
                device_index = int(self.source) if self.source.isdigit() else 0
                cap = cv2.VideoCapture(device_index)
            elif self.source_type == "mp4":
                if not os.path.exists(self.source):
                    self.ultimo_error = f"Archivo de video no encontrado: {self.source}"
                    return None
                cap = cv2.VideoCapture(self.source)
            elif self.source_type == VideoSourceType.RTSP.value:
                cap = cv2.VideoCapture(self.source, cv2.CAP_FFMPEG)
            else:
                cap = cv2.VideoCapture(self.source)

            if cap and cap.isOpened():
                return cap
            return None
        except Exception as e:
            self.ultimo_error = f"Error al abrir fuente de video: {str(e)}"
            return None

    def start(self):
        if self._running:
            return
        self._running = True
        self._thread = threading.Thread(
            target=self._capture_loop,
            name=f"CameraStream-{self.camera_id}",
            daemon=True,
        )
        self._thread.start()

    def stop(self):
        self._running = False
        if self._thread and self._thread.is_alive():
            self._thread.join(timeout=2.0)
        self._set_status(ConnectionStatus.DISCONNECTED)

    def _capture_loop(self):
        retries = 0

        while self._running:
            self._set_status(ConnectionStatus.RECONNECTING if retries > 0 else ConnectionStatus.DISCONNECTED)
            cap = self._open_capture()

            if not cap or not cap.isOpened():
                retries += 1
                self.reconexiones += 1
                err_msg = f"No se pudo conectar a la cámara (Intento {retries}/{self.max_retries})"
                self._set_status(ConnectionStatus.RECONNECTING, err_msg)

                if retries >= self.max_retries:
                    self._set_status(
                        ConnectionStatus.DISCONNECTED,
                        f"Desconectada tras {self.max_retries} intentos fallidos de reconexión.",
                    )
                    break

                time.sleep(self.retry_delay)
                continue

            self._set_status(ConnectionStatus.ONLINE)
            retries = 0
            last_fps_calc = time.time()
            frames_in_second = 0

            while self._running:
                start_time = time.time()
                ret, frame = cap.read()

                if not ret or frame is None:
                    if self.source_type == "mp4":
                        cap.set(cv2.CAP_PROP_POS_FRAMES, 0)
                        ret, frame = cap.read()
                        if not ret or frame is None:
                            break
                    else:
                        break

                encode_start = time.time()
                _, buffer = cv2.imencode('.jpg', frame, [cv2.IMWRITE_JPEG_QUALITY, 75])
                jpeg_bytes = buffer.tobytes()
                latencia = (time.time() - encode_start) * 1000.0

                with self._lock:
                    self._last_raw_frame = frame
                    self._last_jpeg_bytes = jpeg_bytes
                    self._frame_buffer.append(frame.copy())
                    self.frames_procesados += 1
                    self.latencia_ms = round(latencia, 2)

                for cb in self._ai_callbacks:
                    try:
                        cb(frame, self.camera_id)
                    except Exception:
                        pass

                frames_in_second += 1
                now = time.time()
                if now - last_fps_calc >= 1.0:
                    self.fps_actual = round(frames_in_second / (now - last_fps_calc), 1)
                    frames_in_second = 0
                    last_fps_calc = now

                elapsed = time.time() - start_time
                sleep_time = self.frame_delay - elapsed
                if sleep_time > 0:
                    time.sleep(sleep_time)

            cap.release()

            if self._running:
                retries += 1
                self.reconexiones += 1
                self._set_status(ConnectionStatus.RECONNECTING, "Señal de video interrumpida. Reconectando...")
                time.sleep(self.retry_delay)

        self._set_status(ConnectionStatus.DISCONNECTED)

    def get_last_frame_jpeg(self) -> Optional[bytes]:
        with self._lock:
            return self._last_jpeg_bytes

    def get_last_raw_frame(self) -> Optional[np.ndarray]:
        with self._lock:
            return self._last_raw_frame.copy() if self._last_raw_frame is not None else None

    def get_recent_frames(self) -> List[np.ndarray]:
        """Devuelve una copia del búfer circular reciente para generar clips de evidencia MP4."""
        with self._lock:
            return list(self._frame_buffer)

    def register_ai_callback(self, callback: Callable[[np.ndarray, int], Any]):
        if callback not in self._ai_callbacks:
            self._ai_callbacks.append(callback)

    def get_telemetry(self) -> dict:
        return {
            "status": self.status,
            "fps_actual": self.fps_actual,
            "latencia_ms": self.latencia_ms,
            "frames_procesados": self.frames_procesados,
            "reconexiones": self.reconexiones,
            "captura_activa": self._running,
            "ultimo_error": self.ultimo_error,
        }
