"""
Detector de Movimientos Bruscos y Agresivos con Cinemática Normalizada y Persistencia Temporal.
RF-03: Evalúa velocidad/aceleración relativa a la escala corporal y cinemática de muñecas
para evitar falsos positivos por caminar, saludar o acercarse a la cámara.
"""
import time
from typing import Dict, Any, Optional
from app.core.config import settings


class SuddenMovementDetector:
    def __init__(
        self,
        velocity_threshold_px_s: Optional[float] = None,
        acceleration_threshold: Optional[float] = None,
        min_consecutive_frames: Optional[int] = None,
    ):
        # Umbrales normalizados (en alturas corporales / s) configurables desde .env
        self.norm_velocity_threshold = float(settings.MOVEMENT_VELOCITY_THRESHOLD)
        self.wrist_velocity_threshold = float(settings.MOVEMENT_WRIST_VELOCITY_THRESHOLD)
        self.norm_acceleration_threshold = float(settings.MOVEMENT_ACCELERATION_THRESHOLD)
        self.min_consecutive_frames = max(
            1,
            min_consecutive_frames if min_consecutive_frames is not None else settings.AI_PERSISTENCE_FRAMES,
        )
        # Compatibilidad opcional con umbrales en píxeles si se pasan explícitamente
        self.velocity_threshold = velocity_threshold_px_s
        self.acceleration_threshold = acceleration_threshold
        self._history: Dict[int, Dict[str, Any]] = {}

    def _extract_wrists(self, pose_data: Optional[Dict[str, Any]]) -> Dict[str, tuple[float, float]]:
        wrists: Dict[str, tuple[float, float]] = {}
        if not pose_data or "keypoints" not in pose_data:
            return wrists
        for kp in pose_data["keypoints"]:
            name = kp.get("name")
            if name in ("LEFT_WRIST", "RIGHT_WRIST") and float(kp.get("visibility", 0.0)) >= 0.65:
                wrists[name] = (float(kp["x"]), float(kp["y"]))
        return wrists

    def analyze(
        self,
        person_id: int,
        box: Dict[str, Any],
        pose_data: Optional[Dict[str, Any]],
    ) -> Dict[str, Any]:
        now = time.time()
        cx = (box["x1"] + box["x2"]) / 2.0
        cy = (box["y1"] + box["y2"]) / 2.0
        box_h = max(80.0, float(box["y2"] - box["y1"]))
        wrists = self._extract_wrists(pose_data)

        hist = self._history.get(person_id)
        if hist is None:
            self._history[person_id] = {
                "last_x": cx,
                "last_y": cy,
                "last_v": 0.0,
                "last_norm_v": 0.0,
                "last_t": now,
                "last_wrists": wrists,
                "streak": 0,
            }
            return {
                "detected": False,
                "instant_trigger": False,
                "confidence": 0.0,
                "details": "Inicializando cinemática",
            }

        dt = now - hist["last_t"]
        # Si hubo una pausa larga (persona salió y volvió a entrar), reiniciar sin alertar
        if dt > 1.5 or dt <= 0.0:
            hist["last_x"] = cx
            hist["last_y"] = cy
            hist["last_v"] = 0.0
            hist["last_norm_v"] = 0.0
            hist["last_t"] = now
            hist["last_wrists"] = wrists
            hist["streak"] = 0
            return {
                "detected": False,
                "instant_trigger": False,
                "confidence": 0.0,
                "details": "Reiniciando ventana temporal",
            }

        dt = max(0.03, dt)
        dist_px = ((cx - hist["last_x"]) ** 2 + (cy - hist["last_y"]) ** 2) ** 0.5
        velocity_px = dist_px / dt
        norm_velocity = velocity_px / box_h  # alturas corporales / segundo
        norm_accel = abs(norm_velocity - hist["last_norm_v"]) / dt

        # Evaluar velocidad rápida de muñecas (golpes/manotazos continuos, no saludar lento)
        max_wrist_norm_v = 0.0
        prev_wrists = hist.get("last_wrists", {})
        for w_name, (wx, wy) in wrists.items():
            if w_name in prev_wrists:
                px, py = prev_wrists[w_name]
                w_dist = ((wx - px) ** 2 + (wy - py) ** 2) ** 0.5
                w_norm_v = (w_dist / dt) / box_h
                if w_norm_v > max_wrist_norm_v:
                    max_wrist_norm_v = w_norm_v

        # Actualizar historial
        hist["last_x"] = cx
        hist["last_y"] = cy
        hist["last_v"] = velocity_px
        hist["last_norm_v"] = norm_velocity
        hist["last_t"] = now
        hist["last_wrists"] = wrists

        # Evaluar si este frame supera umbrales calibrados de movimiento agresivo
        if self.velocity_threshold is not None:
            px_accel = abs(velocity_px - hist["last_v"]) / dt
            accel_limit = self.acceleration_threshold if self.acceleration_threshold is not None else 1200.0
            instant_abrupt = (velocity_px > self.velocity_threshold) or (px_accel > accel_limit)
        else:
            body_abrupt = (
                norm_velocity >= self.norm_velocity_threshold
                and norm_accel >= self.norm_acceleration_threshold
            )
            wrist_abrupt = max_wrist_norm_v >= self.wrist_velocity_threshold
            instant_abrupt = body_abrupt or wrist_abrupt

        if instant_abrupt:
            hist["streak"] += 1
        else:
            hist["streak"] = 0

        # Exigir persistencia temporal continua (6-8 frames seguidos) antes de emitir alerta
        if hist["streak"] >= self.min_consecutive_frames:
            intensity = max(
                norm_velocity / max(0.1, self.norm_velocity_threshold),
                max_wrist_norm_v / max(0.1, self.wrist_velocity_threshold),
            )
            confidence = round(min(0.95, max(settings.CONFIDENCE_THRESHOLD, 0.72 + (intensity - 1.0) * 0.15)), 2)
            return {
                "detected": True,
                "instant_trigger": True,
                "streak": hist["streak"],
                "confidence": confidence,
                "details": (
                    f"Movimiento agresivo sostenido ({hist['streak']} frames): "
                    f"vel_cuerpo={norm_velocity:.2f} h/s, vel_muñeca={max_wrist_norm_v:.2f} h/s"
                ),
            }

        return {
            "detected": False,
            "instant_trigger": instant_abrupt,
            "streak": hist["streak"],
            "confidence": 0.0,
            "details": (
                f"Movimiento en evaluación ({hist['streak']}/{self.min_consecutive_frames} frames)"
                if instant_abrupt
                else "Movimiento dentro de parámetros normales"
            ),
        }

    def reset_person(self, person_id: int):
        self._history.pop(person_id, None)
