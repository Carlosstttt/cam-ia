"""
Detector Experimental de Posibles Gestos de Solicitud de Auxilio.
RF-07: Requiere visibilidad anatómica real (>=0.65) de cabeza, hombros y ambas muñecas
por encima de la cabeza de forma sostenida (AI_PERSISTENCE_FRAMES frames continuos)
para evitar falsos positivos al saludar o mover los brazos.
"""
import time
from typing import Dict, Any, Optional
from app.core.config import settings


class HelpGestureDetector:
    def __init__(self, min_consecutive_frames: Optional[int] = None, min_visibility: float = 0.65):
        self.min_consecutive_frames = max(
            1,
            min_consecutive_frames if min_consecutive_frames is not None else settings.AI_PERSISTENCE_FRAMES,
        )
        self.min_visibility = min_visibility
        self._streaks: Dict[int, Dict[str, Any]] = {}

    def analyze(
        self,
        pose_data: Optional[Dict[str, Any]],
        person_id: int = 0,
    ) -> Dict[str, Any]:
        now = time.time()
        state = self._streaks.setdefault(person_id, {"streak": 0, "last_t": now})

        if now - state["last_t"] > 2.0:
            state["streak"] = 0
        state["last_t"] = now

        if not pose_data or "keypoints" not in pose_data:
            state["streak"] = 0
            return {"detected": False, "confidence": 0.0, "details": "Sin datos de postura"}

        kp_map = {kp["name"]: kp for kp in pose_data["keypoints"]}

        nose = kp_map.get("NOSE")
        l_sh = kp_map.get("LEFT_SHOULDER")
        r_sh = kp_map.get("RIGHT_SHOULDER")
        l_w = kp_map.get("LEFT_WRIST")
        r_w = kp_map.get("RIGHT_WRIST")

        required = [nose, l_sh, r_sh, l_w, r_w]
        if any(kp is None or float(kp.get("visibility", 0.0)) < self.min_visibility for kp in required):
            state["streak"] = 0
            return {"detected": False, "confidence": 0.0, "details": "Extremidades sin visibilidad suficiente"}

        # Ambos brazos claramente alzados por encima de la cabeza (no solo a la altura de hombros)
        shoulder_span = max(20.0, abs(float(l_sh["x"]) - float(r_sh["x"])))
        head_margin = shoulder_span * 0.15
        above_head = (
            float(l_w["y"]) < (float(nose["y"]) - head_margin)
            and float(r_w["y"]) < (float(nose["y"]) - head_margin)
        )

        if above_head:
            state["streak"] += 1
            if state["streak"] >= self.min_consecutive_frames:
                return {
                    "detected": True,
                    "confidence": 0.78,
                    "details": (
                        f"Posible gesto de auxilio sostenido ({state['streak']} frames): "
                        "ambos brazos alzados por encima de la cabeza."
                    ),
                }
            return {
                "detected": False,
                "confidence": 0.0,
                "details": f"Evaluando gesto de auxilio ({state['streak']}/{self.min_consecutive_frames} frames).",
            }

        state["streak"] = 0
        return {"detected": False, "confidence": 0.0, "details": "Sin gestos anormales de auxilio"}
