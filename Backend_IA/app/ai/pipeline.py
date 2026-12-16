"""
Pipeline Central de Inteligencia Artificial y Visión Computacional.
Integra y coordina en tiempo real: YOLO, MediaPipe, Detectores de Caídas,
Inmovilidad, Movimientos Bruscos, Gestos de Auxilio, Armas y Violencia.
Calibrado con redimensionamiento previo (máx. 640px) y persistencia temporal anti falsos positivos.
"""
from datetime import datetime, timezone
import time
import base64
from typing import Dict, Any, List, Optional
import cv2
import numpy as np

from app.schemas.ai import FrameAnalysisResult, PersonDetection, BoundingBox, Keypoint, IncidentSignal
from app.ai.person_detector import PersonDetector
from app.ai.pose_estimator import PoseEstimator
from app.ai.fall_detector import FallDetector
from app.ai.inactivity_detector import InactivityDetector
from app.ai.movement_detector import SuddenMovementDetector
from app.ai.help_gesture_detector import HelpGestureDetector
from app.ai.violence_detector import ViolenceDetector
from app.core.config import settings


class AIPipeline:
    def __init__(self):
        self.person_detector = PersonDetector(
            confidence_threshold=settings.CONFIDENCE_THRESHOLD,
            weapon_confidence_threshold=settings.WEAPON_CONFIDENCE_THRESHOLD,
            persistence_frames=settings.AI_PERSISTENCE_FRAMES,
            device=settings.DEVICE,
        )
        self.pose_estimator = PoseEstimator(
            min_detection_confidence=settings.POSE_MIN_CONFIDENCE,
            min_tracking_confidence=settings.POSE_MIN_CONFIDENCE,
        )
        self.fall_detector = FallDetector()
        self.inactivity_detector = InactivityDetector()
        self.movement_detector = SuddenMovementDetector()
        self.help_detector = HelpGestureDetector()
        self.violence_detector = ViolenceDetector()

        self.max_width = max(320, int(settings.STREAM_FRAME_WIDTH))
        self.jpeg_quality = max(60, min(85, int(settings.STREAM_JPEG_QUALITY)))

        # Registro de cámaras con análisis de IA activado
        self.enabled_camera_ids: set[int] = set()

    def enable_camera(self, camera_id: int):
        self.enabled_camera_ids.add(camera_id)

    def disable_camera(self, camera_id: int):
        self.enabled_camera_ids.discard(camera_id)

    def is_camera_enabled(self, camera_id: int) -> bool:
        return camera_id in self.enabled_camera_ids

    def _resize_for_inference(self, frame: np.ndarray) -> np.ndarray:
        h, w = frame.shape[:2]
        if w <= self.max_width:
            return frame
        scale = self.max_width / float(w)
        new_h = max(2, int(round(h * scale)))
        return cv2.resize(frame, (self.max_width, new_h), interpolation=cv2.INTER_AREA)

    def process_frame(
        self,
        frame: np.ndarray,
        camera_id: Optional[int] = None,
        include_annotated_image: bool = False,
    ) -> FrameAnalysisResult:
        """
        Ejecuta el pipeline completo de visión por computadora sobre el fotograma redimensionado.
        Solo emite señales de riesgo que superan CONFIDENCE_THRESHOLD y persistencia temporal.
        """
        start_time = time.time()
        proc_frame = self._resize_for_inference(frame)
        detected_persons = self.person_detector.detect_and_track(proc_frame, persist=True)

        persons_out: List[PersonDetection] = []
        signals_out: List[IncidentSignal] = []
        movement_signals: List[Dict[str, Any]] = []
        min_conf = float(settings.CONFIDENCE_THRESHOLD)

        for p in detected_persons:
            pid = p["person_id"]
            box_data = p["box"]
            bbox = BoundingBox(**box_data)

            # Estimación de postura con MediaPipe usando ROI de la persona
            crop_box = (int(box_data["x1"]), int(box_data["y1"]), int(box_data["x2"]), int(box_data["y2"]))
            pose_res = self.pose_estimator.estimate_pose(proc_frame, crop_box=crop_box)

            keypoints_list: Optional[List[Keypoint]] = None
            torso_angle = 0.0
            posture = "VERTICAL"

            if pose_res:
                keypoints_list = [Keypoint(**kp) for kp in pose_res.get("keypoints", [])]
                torso_angle = pose_res.get("torso_angle", 0.0)
                posture = pose_res.get("posture", "VERTICAL")

            persons_out.append(PersonDetection(
                person_id=pid,
                box=bbox,
                torso_angle=torso_angle,
                posture=posture,
                keypoints=keypoints_list,
            ))

            # 1. Detector de Caídas (RF-04)
            fall_res = self.fall_detector.analyze(pid, box_data, pose_res)
            if fall_res.get("detected"):
                conf = float(fall_res.get("confianza", fall_res.get("confidence", 0.85)))
                if conf >= min_conf:
                    signals_out.append(IncidentSignal(
                        tipo="Caída",
                        detectado=True,
                        confianza=conf,
                        detalles=f"Persona #{pid}: {fall_res.get('details', '')}",
                    ))

            # 2. Detector de Inmovilidad Prolongada en suelo (RF-06)
            inactivity_res = self.inactivity_detector.analyze(pid, box_data, pose_res)
            if inactivity_res.get("detected"):
                conf = float(inactivity_res.get("confidence", 0.85))
                if conf >= min_conf:
                    signals_out.append(IncidentSignal(
                        tipo="Persona inmóvil",
                        detectado=True,
                        confianza=conf,
                        detalles=f"Persona #{pid}: {inactivity_res.get('details', '')}",
                    ))

            # 3. Detector de Movimientos Bruscos/Agresivos (RF-03)
            move_res = self.movement_detector.analyze(pid, box_data, pose_res)
            movement_signals.append(move_res)
            if move_res.get("detected"):
                conf = float(move_res.get("confidence", min_conf))
                if conf >= min_conf:
                    signals_out.append(IncidentSignal(
                        tipo="Movimiento brusco",
                        detectado=True,
                        confianza=conf,
                        detalles=f"Persona #{pid}: {move_res.get('details', '')}",
                    ))

            # 4. Detector de Gestos de Auxilio (RF-07)
            help_res = self.help_detector.analyze(pose_res, person_id=pid)
            if help_res.get("detected"):
                conf = float(help_res.get("confidence", min_conf))
                if conf >= min_conf:
                    signals_out.append(IncidentSignal(
                        tipo="Posible solicitud de auxilio",
                        detectado=True,
                        confianza=conf,
                        detalles=f"Persona #{pid}: {help_res.get('details', '')}",
                        es_heuristico=True,
                    ))

        # 5. Detector de Posibles Peleas y Agresiones (RF-05) con persistencia temporal
        violence_res = self.violence_detector.analyze(
            detected_persons,
            movement_signals,
            camera_id=camera_id,
        )
        if violence_res.get("detected"):
            conf = float(violence_res.get("confidence", min_conf))
            if conf >= min_conf:
                signals_out.append(IncidentSignal(
                    tipo="Posible agresión",
                    detectado=True,
                    confianza=conf,
                    detalles=violence_res.get("details", ""),
                    es_heuristico=violence_res.get("is_heuristic", True),
                ))

        # 6. Detector conservador de armas (excluye objetos cotidianos COCO, requiere >0.75 + persistencia)
        if detected_persons:
            weapon_res = self.person_detector.detect_weapons(proc_frame, camera_id=camera_id)
            if weapon_res.get("detected"):
                conf = float(weapon_res.get("confidence", 0.0))
                if conf >= max(0.76, settings.WEAPON_CONFIDENCE_THRESHOLD):
                    signals_out.append(IncidentSignal(
                        tipo="Arma detectada",
                        detectado=True,
                        confianza=conf,
                        detalles=weapon_res.get("details", ""),
                    ))

        latency_ms = round((time.time() - start_time) * 1000.0, 2)

        image_b64 = None
        if include_annotated_image:
            annotated = self.person_detector.draw_annotations(proc_frame, detected_persons)
            _, buffer = cv2.imencode(
                ".jpg",
                annotated,
                [cv2.IMWRITE_JPEG_QUALITY, self.jpeg_quality],
            )
            image_b64 = base64.b64encode(buffer).decode("utf-8")

        return FrameAnalysisResult(
            timestamp=datetime.now(timezone.utc).isoformat(),
            camera_id=camera_id,
            num_personas=len(persons_out),
            personas=persons_out,
            senales_riesgo=signals_out,
            latencia_ms=latency_ms,
            imagen_anotada_b64=image_b64,
        )


# Instancia singleton del pipeline de IA
ai_pipeline = AIPipeline()
