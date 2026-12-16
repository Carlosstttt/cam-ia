"""
Módulo de Detección y Seguimiento Temporal de Personas mediante YOLO (Ultralytics).
RF-02: Detección de personas, coordenadas, confianza y seguimiento temporal (tracking).
Incluye filtro anti falsos positivos para objetos cotidianos COCO y persistencia temporal para armas.
"""
import time
from typing import List, Dict, Any, Optional, Tuple
import numpy as np
import cv2
from app.core.config import settings

# Clases cotidianas de COCO que NUNCA deben interpretarse como armas
EVERYDAY_EXCLUDED_COCO_CLASSES = {
    25,  # umbrella
    34,  # baseball bat (frecuente falso positivo con brazos/tubos en COCO genérico)
    39,  # bottle
    41,  # cup
    42,  # fork
    44,  # spoon
    65,  # remote
    67,  # cell phone
    73,  # book
    76,  # scissors
    79,  # toothbrush
}

# Solo clase arma blanca real en COCO estándar (knife=43); nunca objetos cotidianos
COCO_WEAPON_CLASS_IDS = {43}


class PersonDetector:
    _model = None

    def __init__(
        self,
        confidence_threshold: Optional[float] = None,
        weapon_confidence_threshold: Optional[float] = None,
        persistence_frames: Optional[int] = None,
        device: Optional[str] = None,
    ):
        self.confidence_threshold = (
            confidence_threshold if confidence_threshold is not None else settings.CONFIDENCE_THRESHOLD
        )
        self.weapon_confidence_threshold = (
            weapon_confidence_threshold
            if weapon_confidence_threshold is not None
            else settings.WEAPON_CONFIDENCE_THRESHOLD
        )
        self.persistence_frames = max(
            1,
            persistence_frames if persistence_frames is not None else settings.AI_PERSISTENCE_FRAMES,
        )
        self.device = device or settings.DEVICE
        self.max_inference_width = max(320, int(settings.STREAM_FRAME_WIDTH))
        self._yolo_available = False
        # Persistencia temporal por cámara para detecciones de armas: { cam_key: { "streak": int, "last_t": float } }
        self._weapon_streak: Dict[int, Dict[str, Any]] = {}
        self._load_model()

    def _load_model(self):
        """Carga perezosa del modelo YOLOv8 Nano optimizado para CPU."""
        try:
            from ultralytics import YOLO
            if PersonDetector._model is None:
                PersonDetector._model = YOLO("yolov8n.pt")
            self.model = PersonDetector._model
            self._yolo_available = True
        except Exception:
            self._yolo_available = False

    @property
    def is_available(self) -> bool:
        return self._yolo_available

    def _prepare_frame(self, frame: np.ndarray) -> Tuple[np.ndarray, float]:
        """Redimensiona el frame a un máximo de 640px de ancho antes de inferencia en CPU."""
        h, w = frame.shape[:2]
        if w <= self.max_inference_width:
            return frame, 1.0
        scale = self.max_inference_width / float(w)
        new_h = max(2, int(round(h * scale)))
        resized = cv2.resize(frame, (self.max_inference_width, new_h), interpolation=cv2.INTER_AREA)
        return resized, 1.0 / scale

    def detect_and_track(self, frame: np.ndarray, persist: bool = True) -> List[Dict[str, Any]]:
        """
        Ejecuta la inferencia de YOLO y seguimiento temporal sobre el fotograma.
        Filtra únicamente la clase 'person' (clase 0 en COCO) con umbral calibrado.
        """
        if not self._yolo_available:
            return []

        try:
            proc_frame, inv_scale = self._prepare_frame(frame)
            results = self.model.track(
                proc_frame,
                persist=persist,
                classes=[0],  # 0 = person
                conf=self.confidence_threshold,
                imgsz=self.max_inference_width,
                device=self.device,
                verbose=False,
            )

            detected_persons = []
            if results and len(results) > 0:
                boxes = results[0].boxes
                if boxes is not None:
                    for i, box in enumerate(boxes):
                        xyxy = box.xyxy[0].cpu().numpy() * inv_scale
                        conf = float(box.conf[0].cpu().numpy())
                        cls_id = int(box.cls[0].cpu().numpy())
                        track_id = int(box.id[0].cpu().numpy()) if box.id is not None else i + 1

                        if cls_id == 0 and conf >= self.confidence_threshold:
                            detected_persons.append({
                                "person_id": track_id,
                                "box": {
                                    "x1": round(float(xyxy[0]), 1),
                                    "y1": round(float(xyxy[1]), 1),
                                    "x2": round(float(xyxy[2]), 1),
                                    "y2": round(float(xyxy[3]), 1),
                                    "confidence": round(conf, 3),
                                    "track_id": track_id,
                                },
                            })

            return detected_persons
        except Exception:
            return []

    def detect_weapons(self, frame: np.ndarray, camera_id: Optional[int] = None) -> Dict[str, Any]:
        """
        Detección conservadora de armas en COCO (excluye explícitamente celulares, botellas, controles, etc.).
        Requiere confianza estricta (>0.75, por defecto 0.78) y persistencia continua de N frames seguidos.
        """
        if not self._yolo_available:
            return {"detected": False, "confidence": 0.0, "details": "YOLO no disponible"}

        cam_key = camera_id if camera_id is not None else 0
        now = time.time()
        state = self._weapon_streak.setdefault(cam_key, {"streak": 0, "last_t": now})

        # Si pasó demasiado tiempo entre inferencias, reiniciar racha
        if now - state["last_t"] > 2.5:
            state["streak"] = 0
        state["last_t"] = now

        try:
            proc_frame, _ = self._prepare_frame(frame)
            frame_area = float(max(1, proc_frame.shape[0] * proc_frame.shape[1]))
            min_conf = max(0.76, float(self.weapon_confidence_threshold))

            results = self.model.predict(
                proc_frame,
                classes=list(COCO_WEAPON_CLASS_IDS),
                conf=min_conf,
                imgsz=self.max_inference_width,
                device=self.device,
                verbose=False,
            )

            best_conf = 0.0
            best_label = ""
            if results and len(results) > 0 and results[0].boxes is not None:
                names = getattr(self.model, "names", {}) or {}
                for box in results[0].boxes:
                    cls_id = int(box.cls[0].cpu().numpy())
                    if cls_id in EVERYDAY_EXCLUDED_COCO_CLASSES or cls_id not in COCO_WEAPON_CLASS_IDS:
                        continue
                    conf = float(box.conf[0].cpu().numpy())
                    xyxy = box.xyxy[0].cpu().numpy()
                    bw = max(1.0, float(xyxy[2] - xyxy[0]))
                    bh = max(1.0, float(xyxy[3] - xyxy[1]))
                    area_ratio = (bw * bh) / frame_area
                    # Descartar ruido diminuto o falsas cajas gigantes de fondo
                    if area_ratio < 0.004 or area_ratio > 0.35:
                        continue
                    if conf >= min_conf and conf > best_conf:
                        best_conf = conf
                        best_label = str(names.get(cls_id, "weapon"))

            if best_conf >= min_conf:
                state["streak"] += 1
                if state["streak"] >= self.persistence_frames:
                    return {
                        "detected": True,
                        "confidence": round(best_conf, 3),
                        "details": (
                            f"Objeto punzocortante ({best_label}) persistente durante "
                            f"{state['streak']} frames continuos (conf={int(best_conf * 100)}%)."
                        ),
                    }
                return {
                    "detected": False,
                    "confidence": round(best_conf, 3),
                    "details": f"Evaluando persistencia de arma ({state['streak']}/{self.persistence_frames} frames).",
                }

            state["streak"] = 0
            return {"detected": False, "confidence": 0.0, "details": "Sin armas detectadas."}
        except Exception:
            state["streak"] = 0
            return {"detected": False, "confidence": 0.0, "details": "Error en detección de armas."}

    def draw_annotations(self, frame: np.ndarray, persons: List[Dict[str, Any]]) -> np.ndarray:
        """Dibuja bounding boxes y etiquetas sobre el fotograma."""
        annotated = frame.copy()
        for p in persons:
            b = p["box"]
            x1, y1, x2, y2 = int(b["x1"]), int(b["y1"]), int(b["x2"]), int(b["y2"])
            track_id = b.get("track_id", "?")
            conf = b.get("confidence", 0.0)

            cv2.rectangle(annotated, (x1, y1), (x2, y2), (0, 255, 0), 2)
            label = f"Persona #{track_id} ({int(conf * 100)}%)"
            (tw, th), _ = cv2.getTextSize(label, cv2.FONT_HERSHEY_SIMPLEX, 0.5, 1)
            top_y = max(th + 6, y1)
            cv2.rectangle(annotated, (x1, top_y - 20), (x1 + tw + 6, top_y), (0, 255, 0), -1)
            cv2.putText(annotated, label, (x1 + 3, top_y - 5), cv2.FONT_HERSHEY_SIMPLEX, 0.5, (0, 0, 0), 1, cv2.LINE_AA)

        return annotated
