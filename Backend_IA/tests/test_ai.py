"""
Pruebas automatizadas de Inteligencia Artificial y Visión Computacional (Vigía).
"""
import io
import time
import pytest
import numpy as np
import cv2

from app.models.user import User
from app.models.zone import Zone
from app.models.enums import UserRole, UserStatus
from app.core.security import get_password_hash
from app.ai.pipeline import ai_pipeline
from app.ai.fall_detector import FallDetector
from app.ai.inactivity_detector import InactivityDetector
from app.ai.movement_detector import SuddenMovementDetector
from app.ai.help_gesture_detector import HelpGestureDetector
from app.ai.violence_detector import ViolenceDetector, IViolenceActionModel


@pytest.fixture(autouse=True)
def seed_ai_users(db):
    if not db.query(User).filter(User.email == "admin.ai@example.com").first():
        admin = User(
            name="Admin IA",
            email="admin.ai@example.com",
            password_hash=get_password_hash("AiPass123*"),
            role=UserRole.ADMIN,
            status=UserStatus.ACTIVE,
        )
        operator = User(
            name="Operador IA",
            email="operator.ai@example.com",
            password_hash=get_password_hash("AiPass123*"),
            role=UserRole.OPERATOR,
            status=UserStatus.ACTIVE,
        )
        auditor = User(
            name="Auditor IA",
            email="auditor.ai@example.com",
            password_hash=get_password_hash("AiPass123*"),
            role=UserRole.AUDITOR,
            status=UserStatus.ACTIVE,
        )
        db.add_all([admin, operator, auditor])
        db.commit()

    if not db.query(Zone).filter(Zone.name == "Zona IA Test").first():
        db.add(Zone(name="Zona IA Test", description="Zona de pruebas IA"))
        db.commit()


def get_ai_token(client, email: str, password: str = "AiPass123*") -> str:
    res = client.post("/api/auth/login", json={"email": email, "password": password})
    assert res.status_code == 200
    return res.json()["access_token"]


def test_ai_status_endpoint(client):
    token = get_ai_token(client, "admin.ai@example.com")
    res = client.get("/api/ai/status", headers={"Authorization": f"Bearer {token}"})
    assert res.status_code == 200
    data = res.json()
    assert "yolo_disponible" in data
    assert "mediapipe_disponible" in data
    assert "metricas" in data


def test_ai_models_catalog_endpoint(client):
    token = get_ai_token(client, "operator.ai@example.com")
    res = client.get("/api/ai/models", headers={"Authorization": f"Bearer {token}"})
    assert res.status_code == 200
    models = res.json()
    assert len(models) >= 5
    model_names = [m["nombre"] for m in models]
    assert any("YOLO" in n for n in model_names)
    assert any("MediaPipe" in n for n in model_names)


def test_fall_detector_unit():
    detector = FallDetector(confirmation_seconds=0.1)
    person_id = 101

    box_standing = {"x1": 100, "y1": 50, "x2": 150, "y2": 200}
    pose_standing = {"posture": "VERTICAL", "torso_angle": 10.0}
    assert detector.analyze(person_id, box_standing, pose_standing)["detected"] is False

    box_falling = {"x1": 80, "y1": 180, "x2": 240, "y2": 240}
    pose_falling = {"posture": "HORIZONTAL", "torso_angle": 75.0}
    detector.analyze(person_id, box_falling, pose_falling)
    time.sleep(0.15)
    res3 = detector.analyze(person_id, box_falling, pose_falling)
    assert res3["detected"] is True
    assert "Posible caída confirmada" in res3["details"]


def test_inactivity_detector_unit():
    detector = InactivityDetector(threshold_seconds=0.1, movement_tolerance_px=15.0)
    person_id = 102
    box = {"x1": 100, "y1": 100, "x2": 180, "y2": 150}
    pose = {"posture": "HORIZONTAL"}
    detector.analyze(person_id, box, pose)
    time.sleep(0.15)
    res = detector.analyze(person_id, box, pose)
    assert res["detected"] is True
    assert "Inmovilidad prolongada" in res["details"]


def test_sudden_movement_detector_unit():
    detector = SuddenMovementDetector(velocity_threshold_px_s=200.0)
    person_id = 103
    detector.analyze(person_id, {"x1": 50, "y1": 50, "x2": 100, "y2": 150}, None)
    time.sleep(0.05)
    res = detector.analyze(person_id, {"x1": 300, "y1": 250, "x2": 350, "y2": 350}, None)
    assert res["detected"] is True
    assert "Movimiento brusco detectado" in res["details"]


def test_help_gesture_detector_unit():
    detector = HelpGestureDetector()
    pose_help = {
        "keypoints": [
            {"id": 0, "name": "NOSE", "x": 100, "y": 80, "z": 0, "visibility": 0.9},
            {"id": 11, "name": "LEFT_SHOULDER", "x": 80, "y": 120, "z": 0, "visibility": 0.9},
            {"id": 12, "name": "RIGHT_SHOULDER", "x": 120, "y": 120, "z": 0, "visibility": 0.9},
            {"id": 15, "name": "LEFT_WRIST", "x": 70, "y": 40, "z": 0, "visibility": 0.9},
            {"id": 16, "name": "RIGHT_WRIST", "x": 130, "y": 40, "z": 0, "visibility": 0.9},
        ]
    }
    res = detector.analyze(pose_help)
    assert res["detected"] is True
    assert "auxilio" in res["details"].lower()


def test_violence_detector_heuristic_and_interface_unit():
    detector = ViolenceDetector()
    p1 = {"person_id": 1, "box": {"x1": 100, "y1": 100, "x2": 180, "y2": 250}}
    p2 = {"person_id": 2, "box": {"x1": 120, "y1": 100, "x2": 190, "y2": 250}}
    movement_active = [{"detectado": True}]

    res = detector.analyze([p1, p2], movement_active)
    assert res["detected"] is True
    assert res["is_heuristic"] is True

    class MockActionModel(IViolenceActionModel):
        def predict(self, frame_sequence):
            return {"detected": True, "confidence": 0.95, "action_label": "Pelea Confirmada por Modelo 3D"}

    detector.register_custom_action_model(MockActionModel())
    res_custom = detector.analyze([p1, p2], movement_active)
    assert res_custom["confidence"] == 0.95


def test_analyze_image_endpoint(client):
    token = get_ai_token(client, "admin.ai@example.com")
    img = np.zeros((300, 300, 3), dtype=np.uint8)
    cv2.circle(img, (150, 150), 50, (255, 255, 255), -1)
    _, buffer = cv2.imencode(".jpg", img)

    res = client.post(
        "/api/ai/analyze-image",
        headers={"Authorization": f"Bearer {token}"},
        files={"file": ("test_image.jpg", io.BytesIO(buffer.tobytes()), "image/jpeg")},
    )
    assert res.status_code == 200
    data = res.json()
    assert "num_personas" in data
    assert "latencia_ms" in data


def test_analyze_video_endpoint(client):
    token = get_ai_token(client, "admin.ai@example.com")
    res = client.post(
        "/api/ai/analyze-video",
        headers={"Authorization": f"Bearer {token}"},
        data={"video_path": "tests/test_video.mp4", "sample_rate": 5},
    )
    assert res.status_code == 200
    data = res.json()
    assert data["fotogramas_analizados"] > 0


def test_camera_ai_enable_disable_permissions(client):
    admin_token = get_ai_token(client, "admin.ai@example.com")
    auditor_token = get_ai_token(client, "auditor.ai@example.com")

    zones_res = client.get("/api/zones", headers={"Authorization": f"Bearer {admin_token}"})
    zone_id = zones_res.json()["items"][0]["id"]

    cam_res = client.post(
        "/api/cameras",
        headers={"Authorization": f"Bearer {admin_token}"},
        json={
            "zone_id": zone_id,
            "name": "Cámara IA Test Vigía",
            "source_type": "webcam",
            "source": "0",
            "fps": 15,
        },
    )
    assert cam_res.status_code == 201
    cam_id = cam_res.json()["id"]

    # AUDITOR no puede activar IA en cámara (403)
    res_aud = client.post(
        f"/api/ai/cameras/{cam_id}/enable",
        headers={"Authorization": f"Bearer {auditor_token}"},
    )
    assert res_aud.status_code == 403

    # ADMIN sí puede activar y desactivar
    res_enable = client.post(
        f"/api/ai/cameras/{cam_id}/enable",
        headers={"Authorization": f"Bearer {admin_token}"},
    )
    assert res_enable.status_code == 200
    assert ai_pipeline.is_camera_enabled(cam_id) is True

    res_disable = client.post(
        f"/api/ai/cameras/{cam_id}/disable",
        headers={"Authorization": f"Bearer {admin_token}"},
    )
    assert res_disable.status_code == 200
    assert ai_pipeline.is_camera_enabled(cam_id) is False
