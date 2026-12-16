"""
Procesador de Flujos de Video en Segundo Plano con OpenCV (Vigía).
Optimizado para baja latencia y alta fluidez en CPU:
- CAP_PROP_BUFFERSIZE=1 + resolución controlada (640x480)
- Redimensionamiento previo a inferencia (máx. 640px de ancho)
- Inferencia IA desacoplada en hilo dedicado con frame skipping (AI_FRAME_SKIP)
- Reutilización de detecciones cacheadas sobre fotogramas intermedios
- Compresión MJPEG ligera (IMWRITE_JPEG_QUALITY 70-75)
"""
import os
import time
import threading
from collections import deque
from typing import Optional, Callable, Any, Union, List, Dict
import cv2
import numpy as np

from app.core.config import settings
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

        # Parámetros de optimización de video/CPU desde configuración
        self.max_width = max(320, int(settings.STREAM_FRAME_WIDTH))
        self.target_height = max(240, int(settings.STREAM_FRAME_HEIGHT))
        self.jpeg_quality = max(60, min(85, int(settings.STREAM_JPEG_QUALITY)))
        self.ai_frame_skip = max(1, int(settings.AI_FRAME_SKIP))

        self._running = False
        self._thread: Optional[threading.Thread] = None
        self._ai_thread: Optional[threading.Thread] = None
        self._lock = threading.Lock()

        # Canal no bloqueante de 1 slot para inferencia IA desacoplada
        self._ai_lock = threading.Lock()
        self._ai_event = threading.Event()
        self._pending_ai_frame: Optional[np.ndarray] = None
        self._ai_busy = False

        # Caché de últimas detecciones para dibujarlas en frames intermedios sin bloquear FPS
        self._overlay_lock = threading.Lock()
        self._last_overlay_boxes: List[Dict[str, Any]] = []
        self._last_overlay_alerts: List[str] = []
        self._last_overlay_ts: float = 0.0
        self._overlay_ttl_seconds: float = 1.5

        # Telemetría en memoria
        self.status: ConnectionStatus = ConnectionStatus.DISCONNECTED
        self.fps_actual: float = 0.0
        self.latencia_ms: float = 0.0
        self.frames_procesados: int = 0
        self.reconexiones: int = 0
        self.ultimo_error: Optional[str] = None

        self._last_raw_frame: Optional[np.ndarray] = None
        self._last_jpeg_bytes: Optional[bytes] = None
        self._frame_seq: int = 0
        self._frame_buffer: deque[np.ndarray] = deque(maxlen=max(15, self.target_fps * 4))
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
        """Abre la captura de OpenCV con buffer mínimo (1) y resolución controlada (640x480)."""
        try:
            cap: Optional[cv2.VideoCapture] = None
            if self.source_type == VideoSourceType.WEBCAM.value:
                device_index = int(self.source) if self.source.isdigit() else 0
                if os.name == "nt":
                    cap = cv2.VideoCapture(device_index, cv2.CAP_DSHOW)
                    if not cap or not cap.isOpened():
                        cap = cv2.VideoCapture(device_index)
                else:
                    cap = cv2.VideoCapture(device_index)
            elif self.source_type == "mp4":
                if not os.path.exists(self.source):
                    self.ultimo_error = f"Archivo de video no encontrado: {self.source}"
                    return None
                cap = cv2.VideoCapture(self.source)
            elif self.source_type == VideoSourceType.RTSP.value:
                os.environ.setdefault(
                    "OPENCV_FFMPEG_CAPTURE_OPTIONS",
                    "rtsp_transport;tcp|fflags;nobuffer|flags;low_delay",
                )
                cap = cv2.VideoCapture(self.source, cv2.CAP_FFMPEG)
            else:
                cap = cv2.VideoCapture(self.source)

            if cap and cap.isOpened():
                # Descartar frames viejos acumulados en el buffer interno de OpenCV
                cap.set(cv2.CAP_PROP_BUFFERSIZE, 1)
                if self.source_type in (VideoSourceType.WEBCAM.value, VideoSourceType.RTSP.value):
                    cap.set(cv2.CAP_PROP_FRAME_WIDTH, self.max_width)
                    cap.set(cv2.CAP_PROP_FRAME_HEIGHT, self.target_height)
                    cap.set(cv2.CAP_PROP_FPS, self.target_fps)
                return cap
            return None
        except Exception as e:
            self.ultimo_error = f"Error al abrir fuente de video: {str(e)}"
            return None

    def _resize_frame(self, frame: np.ndarray) -> np.ndarray:
        """Redimensiona el frame a un ancho máximo (por defecto 640px) manteniendo proporción."""
        h, w = frame.shape[:2]
        if w <= self.max_width:
            return frame
        scale = self.max_width / float(w)
        new_h = max(2, int(round(h * scale)))
        return cv2.resize(frame, (self.max_width, new_h), interpolation=cv2.INTER_AREA)

    def _cache_overlay_from_result(self, result: Any):
        """Extrae bounding boxes y señales activas del resultado de IA para frames intermedios."""
        if result is None:
            return
        boxes: List[Dict[str, Any]] = []
        alerts: List[str] = []

        personas = getattr(result, "personas", None)
        if personas is not None:
            for p in personas:
                box = getattr(p, "box", None)
                if box is None:
                    continue
                boxes.append({
                    "x1": int(box.x1),
                    "y1": int(box.y1),
                    "x2": int(box.x2),
                    "y2": int(box.y2),
                    "label": f"ID #{p.person_id} ({int(box.confidence * 100)}%) {p.posture}",
                })

        senales = getattr(result, "senales_riesgo", None)
        if senales is not None:
            for sig in senales:
                if getattr(sig, "detectado", False):
                    alerts.append(f"{sig.tipo} ({int(sig.confianza * 100)}%)")

        with self._overlay_lock:
            self._last_overlay_boxes = boxes
            self._last_overlay_alerts = alerts
            self._last_overlay_ts = time.time()

    def _draw_cached_overlay(self, frame: np.ndarray) -> np.ndarray:
        """Dibuja las últimas detecciones cacheadas sobre los frames intermedios sin costo de inferencia."""
        if not self._ai_callbacks:
            return frame

        with self._overlay_lock:
            if not self._last_overlay_boxes and not self._last_overlay_alerts:
                return frame
            if (time.time() - self._last_overlay_ts) > self._overlay_ttl_seconds:
                self._last_overlay_boxes = []
                self._last_overlay_alerts = []
                return frame
            boxes = list(self._last_overlay_boxes)
            alerts = list(self._last_overlay_alerts)

        annotated = frame.copy()
        box_color = (0, 0, 255) if alerts else (0, 220, 90)
        for b in boxes:
            x1, y1, x2, y2 = b["x1"], b["y1"], b["x2"], b["y2"]
            cv2.rectangle(annotated, (x1, y1), (x2, y2), box_color, 2)
            label = b["label"]
            (tw, th), _ = cv2.getTextSize(label, cv2.FONT_HERSHEY_SIMPLEX, 0.45, 1)
            top_y = max(th + 6, y1)
            cv2.rectangle(annotated, (x1, top_y - th - 6), (x1 + tw + 6, top_y), box_color, -1)
            cv2.putText(
                annotated,
                label,
                (x1 + 3, top_y - 4),
                cv2.FONT_HERSHEY_SIMPLEX,
                0.45,
                (255, 255, 255) if alerts else (0, 0, 0),
                1,
                cv2.LINE_AA,
            )

        if alerts:
            banner = "ALERTA: " + " | ".join(alerts[:2])
            cv2.rectangle(annotated, (0, 0), (annotated.shape[1], 28), (0, 0, 200), -1)
            cv2.putText(
                annotated,
                banner,
                (10, 19),
                cv2.FONT_HERSHEY_SIMPLEX,
                0.55,
                (255, 255, 255),
                2,
                cv2.LINE_AA,
            )

        return annotated

    def _submit_frame_for_ai(self, frame: np.ndarray):
        """Encola un frame para el hilo de IA sin bloquear jamás el bucle de captura."""
        if not self._ai_callbacks or self._ai_busy:
            return
        with self._ai_lock:
            self._pending_ai_frame = frame.copy()
        self._ai_event.set()

    def _ai_worker_loop(self):
        """Hilo dedicado para inferencia pesada (YOLO/MediaPipe) desacoplado de la captura de video."""
        while self._running:
            triggered = self._ai_event.wait(timeout=0.25)
            if not triggered or not self._running:
                continue
            self._ai_event.clear()

            with self._ai_lock:
                frame = self._pending_ai_frame
                self._pending_ai_frame = None

            if frame is None or not self._ai_callbacks:
                continue

            self._ai_busy = True
            try:
                callbacks = list(self._ai_callbacks)
                for cb in callbacks:
                    try:
                        res = cb(frame, self.camera_id)
                        if res is not None:
                            self._cache_overlay_from_result(res)
                    except Exception:
                        pass
            finally:
                self._ai_busy = False

    def start(self):
        if self._running:
            return
        self._running = True
        self._ai_event.clear()
        self._ai_thread = threading.Thread(
            target=self._ai_worker_loop,
            name=f"CameraAI-{self.camera_id}",
            daemon=True,
        )
        self._ai_thread.start()

        self._thread = threading.Thread(
            target=self._capture_loop,
            name=f"CameraStream-{self.camera_id}",
            daemon=True,
        )
        self._thread.start()

    def stop(self):
        self._running = False
        self._ai_event.set()
        if self._thread and self._thread.is_alive():
            self._thread.join(timeout=2.0)
        if self._ai_thread and self._ai_thread.is_alive():
            self._ai_thread.join(timeout=2.0)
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
            frame_counter = 0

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

                frame = self._resize_frame(frame)
                frame_counter += 1

                # Frame skipping: enviar 1 de cada N frames al hilo de IA (sin bloquear video)
                if self._ai_callbacks and (frame_counter % self.ai_frame_skip == 0):
                    self._submit_frame_for_ai(frame)

                # Superponer últimas detecciones cacheadas para streaming fluido
                stream_frame = self._draw_cached_overlay(frame)

                encode_start = time.time()
                _, buffer = cv2.imencode(
                    ".jpg",
                    stream_frame,
                    [cv2.IMWRITE_JPEG_QUALITY, self.jpeg_quality],
                )
                jpeg_bytes = buffer.tobytes()
                latencia = (time.time() - encode_start) * 1000.0

                with self._lock:
                    self._last_raw_frame = frame
                    self._last_jpeg_bytes = jpeg_bytes
                    self._frame_seq += 1
                    # Guardar en el búfer circular de evidencia sin saturar memoria
                    if frame_counter % 2 == 0 or len(self._frame_buffer) == 0:
                        self._frame_buffer.append(frame.copy())
                    self.frames_procesados += 1
                    self.latencia_ms = round(latencia, 2)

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

    def get_last_frame_with_seq(self) -> tuple[Optional[bytes], int]:
        with self._lock:
            return self._last_jpeg_bytes, self._frame_seq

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

    def clear_ai_callbacks(self):
        self._ai_callbacks.clear()
        with self._overlay_lock:
            self._last_overlay_boxes = []
            self._last_overlay_alerts = []
            self._last_overlay_ts = 0.0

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
