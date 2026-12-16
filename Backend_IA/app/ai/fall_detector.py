"""
Detector de Caídas basado en Análisis Postural y Dinámica Temporal.
RF-04: Evita falsos positivos por encuadres cercanos (busto/cabeza) exigiendo
visibilidad de torso o relación de aspecto claramente horizontal + persistencia continua.
"""
import time
from typing import Dict, Any, Optional
from app.core.config import settings


class FallDetector:
    def __init__(
        self,
        confirmation_seconds: Optional[float] = None,
        min_consecutive_frames: Optional[int] = None,
    ):
        self.confirmation_seconds = (
            confirmation_seconds if confirmation_seconds is not None else settings.FALL_CONFIRMATION_SECONDS
        )
        self.min_consecutive_frames = max(
            1,
            min_consecutive_frames if min_consecutive_frames is not None else settings.AI_PERSISTENCE_FRAMES,
        )
        self._tracking_history: Dict[int, Dict[str, Any]] = {}

    def analyze(
        self,
        person_id: int,
        box: Dict[str, Any],
        pose_data: Optional[Dict[str, Any]],
    ) -> Dict[str, Any]:
        now = time.time()
        w = max(1.0, float(box["x2"] - box["x1"]))
        h = max(1.0, float(box["y2"] - box["y1"]))
        center_y = (box["y1"] + box["y2"]) / 2.0
        aspect_ratio = w / h

        posture = pose_data.get("posture", "VERTICAL") if pose_data else "UNKNOWN"
        torso_angle = float(pose_data.get("torso_angle", 0.0)) if pose_data else 0.0
        torso_visible = bool(pose_data.get("torso_visible", False)) if pose_data else False

        # Evitar falsos positivos de personas sentadas cerca de la webcam (donde w > h pero torso no está horizontal)
        if torso_visible:
            is_horizontal = (posture == "HORIZONTAL" or torso_angle >= 65.0) and aspect_ratio >= 1.15
        else:
            is_horizontal = aspect_ratio >= 1.65

        hist = self._tracking_history.get(person_id)
        if hist is None:
            self._tracking_history[person_id] = {
                "start_horizontal_time": now if is_horizontal else None,
                "last_center_y": center_y,
                "last_time": now,
                "streak": 1 if is_horizontal else 0,
                "detected": False,
            }
            return {"detected": False, "confidence": 0.0, "details": "Inicializando seguimiento"}

        dt = max(0.01, now - hist["last_time"])
        velocity_y = (center_y - hist["last_center_y"]) / dt
        hist["last_center_y"] = center_y
        hist["last_time"] = now

        if is_horizontal:
            if hist["start_horizontal_time"] is None:
                hist["start_horizontal_time"] = now
            hist["streak"] += 1
            duration_in_ground = now - hist["start_horizontal_time"]

            if duration_in_ground >= self.confirmation_seconds and hist["streak"] >= self.min_consecutive_frames:
                confidence = 0.85
                if posture == "HORIZONTAL":
                    confidence += 0.08
                if velocity_y > 100:
                    confidence = min(0.96, confidence + 0.03)

                hist["detected"] = True
                return {
                    "detected": True,
                    "confidence": round(confidence, 2),
                    "details": (
                        f"Posible caída confirmada: postura horizontal durante "
                        f"{round(duration_in_ground, 1)}s ({hist['streak']} frames, torso {torso_angle}°)"
                    ),
                }
        else:
            hist["start_horizontal_time"] = None
            hist["streak"] = 0
            hist["detected"] = False

        return {"detected": False, "confidence": 0.0, "details": f"Postura: {posture}"}

    def reset_person(self, person_id: int):
        self._tracking_history.pop(person_id, None)
