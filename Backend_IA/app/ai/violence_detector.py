"""
Módulo de Detección de Posibles Peleas, Agresiones y Forcejeos con Persistencia Temporal.
RF-05: Requiere proximidad física real (IoU calibrado) + cinemática agresiva sostenida
durante al menos AI_PERSISTENCE_FRAMES (6-8 frames continuos) para eliminar falsos positivos.
"""
import time
from abc import ABC, abstractmethod
from typing import List, Dict, Any, Optional
import numpy as np
from app.core.config import settings


class IViolenceActionModel(ABC):
    """Interfaz estándar para conectar modelos entrenados de reconocimiento de violencia."""

    @abstractmethod
    def predict(self, frame_sequence: List[np.ndarray]) -> Dict[str, Any]:
        pass


class ViolenceDetector:
    def __init__(
        self,
        iou_threshold: Optional[float] = None,
        min_consecutive_frames: Optional[int] = None,
    ):
        self._custom_model: Optional[IViolenceActionModel] = None
        self.iou_threshold = (
            iou_threshold if iou_threshold is not None else float(settings.VIOLENCE_IOU_THRESHOLD)
        )
        self.min_consecutive_frames = max(
            1,
            min_consecutive_frames if min_consecutive_frames is not None else settings.AI_PERSISTENCE_FRAMES,
        )
        # Racha por cámara: { cam_key: { "streak": int, "last_t": float } }
        self._streaks: Dict[int, Dict[str, Any]] = {}

    def register_custom_action_model(self, model: IViolenceActionModel):
        """Permite conectar un modelo de Deep Learning entrenado para detección de violencia."""
        self._custom_model = model

    def analyze(
        self,
        persons: List[Dict[str, Any]],
        movement_signals: List[Dict[str, Any]],
        camera_id: Optional[int] = None,
    ) -> Dict[str, Any]:
        """
        Analiza si existe un forcejeo o agresión sostenida entre 2 o más personas presentes.
        """
        if self._custom_model is not None:
            return self._custom_model.predict([])

        cam_key = camera_id if camera_id is not None else 0
        now = time.time()
        state = self._streaks.setdefault(cam_key, {"streak": 0, "last_t": now})

        if now - state["last_t"] > 2.0:
            state["streak"] = 0
        state["last_t"] = now

        if len(persons) < 2:
            state["streak"] = 0
            return {
                "detected": False,
                "confidence": 0.0,
                "is_heuristic": True,
                "details": "Menos de 2 personas en escena; no aplica forcejeo interpersonal.",
            }

        max_iou = 0.0
        close_interactions = 0
        for i in range(len(persons)):
            for j in range(i + 1, len(persons)):
                iou = self._calculate_iou(persons[i]["box"], persons[j]["box"])
                if iou > max_iou:
                    max_iou = iou
                if iou >= self.iou_threshold:
                    close_interactions += 1

        # Verificar movimiento agresivo real (corrige clave 'detected' vs 'detectado')
        has_abrupt_movement = any(
            bool(m.get("detected") or m.get("instant_trigger") or m.get("detectado"))
            for m in movement_signals
        )

        if close_interactions >= 1 and has_abrupt_movement:
            state["streak"] += 1
            if state["streak"] >= self.min_consecutive_frames:
                confidence = round(
                    min(0.94, max(settings.CONFIDENCE_THRESHOLD, 0.74 + min(0.18, max_iou * 0.4))),
                    2,
                )
                return {
                    "detected": True,
                    "confidence": confidence,
                    "is_heuristic": True,
                    "details": (
                        f"Posible agresión / forcejeo sostenido durante {state['streak']} frames "
                        f"(IoU={max_iou:.2f} + movimiento brusco simultáneo)."
                    ),
                }
            return {
                "detected": False,
                "confidence": 0.0,
                "is_heuristic": True,
                "details": (
                    f"Interacción física en evaluación ({state['streak']}/{self.min_consecutive_frames} frames)."
                ),
            }

        state["streak"] = 0
        return {
            "detected": False,
            "confidence": 0.0,
            "is_heuristic": True,
            "details": "Distanciamiento normal o ausencia de movimientos agresivos.",
        }

    def _calculate_iou(self, b1: Dict[str, Any], b2: Dict[str, Any]) -> float:
        """Calcula Intersection over Union (IoU) entre dos bounding boxes."""
        xA = max(b1["x1"], b2["x1"])
        yA = max(b1["y1"], b2["y1"])
        xB = min(b1["x2"], b2["x2"])
        yB = min(b1["y2"], b2["y2"])

        interArea = max(0.0, xB - xA) * max(0.0, yB - yA)
        boxAArea = max(1.0, (b1["x2"] - b1["x1"]) * (b1["y2"] - b1["y1"]))
        boxBArea = max(1.0, (b2["x2"] - b2["x1"]) * (b2["y2"] - b2["y1"]))

        iou = interArea / float(boxAArea + boxBArea - interArea)
        return round(iou, 3)
