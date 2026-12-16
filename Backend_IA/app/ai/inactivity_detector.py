"""
Detector de Inmovilidad Prolongada en Personas Caídas.
RF-06: Solo alerta cuando la persona permanece inmóvil en postura HORIZONTAL (en el suelo),
nunca por estar sentada o de pie tranquilamente frente a la cámara.
"""
import time
from typing import Dict, Any, Optional
from app.core.config import settings


class InactivityDetector:
    def __init__(
        self,
        threshold_seconds: Optional[float] = None,
        movement_tolerance_px: float = 20.0,
        min_consecutive_frames: Optional[int] = None,
    ):
        self.threshold_seconds = (
            threshold_seconds if threshold_seconds is not None else settings.INACTIVITY_THRESHOLD_SECONDS
        )
        self.movement_tolerance_px = movement_tolerance_px
        self.min_consecutive_frames = max(
            1,
            min_consecutive_frames if min_consecutive_frames is not None else settings.AI_PERSISTENCE_FRAMES,
        )
        self._history: Dict[int, Dict[str, Any]] = {}

    def analyze(
        self,
        person_id: int,
        box: Dict[str, Any],
        pose_data: Optional[Dict[str, Any]],
    ) -> Dict[str, Any]:
        now = time.time()
        center_x = (box["x1"] + box["x2"]) / 2.0
        center_y = (box["y1"] + box["y2"]) / 2.0
        posture = pose_data.get("posture", "UNKNOWN") if pose_data else "UNKNOWN"
        torso_visible = bool(pose_data.get("torso_visible", False)) if pose_data else False

        # Una persona de pie o sentada quieta NO es una emergencia de inmovilidad en el suelo
        is_on_ground = (posture == "HORIZONTAL" and torso_visible)
        if not is_on_ground:
            self._history.pop(person_id, None)
            return {"detected": False, "confidence": 0.0, "details": "Persona erguida/normal"}

        hist = self._history.get(person_id)
        if hist is None:
            self._history[person_id] = {
                "anchor_x": center_x,
                "anchor_y": center_y,
                "still_start_time": now,
                "streak": 1,
                "detected": False,
            }
            return {"detected": False, "confidence": 0.0, "details": "Inicializando monitoreo en suelo"}

        dx = center_x - hist["anchor_x"]
        dy = center_y - hist["anchor_y"]
        dist = (dx ** 2 + dy ** 2) ** 0.5

        if dist < self.movement_tolerance_px:
            hist["streak"] += 1
            duration = now - hist["still_start_time"]
            if duration >= self.threshold_seconds and hist["streak"] >= self.min_consecutive_frames:
                hist["detected"] = True
                return {
                    "detected": True,
                    "confidence": 0.9,
                    "details": (
                        f"Inmovilidad prolongada en suelo: {round(duration, 1)}s "
                        f"({hist['streak']} frames, Postura: {posture})"
                    ),
                }
        else:
            hist["anchor_x"] = center_x
            hist["anchor_y"] = center_y
            hist["still_start_time"] = now
            hist["streak"] = 0

        return {"detected": False, "confidence": 0.0, "details": "Movimiento activo"}

    def reset_person(self, person_id: int):
        self._history.pop(person_id, None)
