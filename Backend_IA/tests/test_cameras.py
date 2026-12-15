"""
Pruebas automatizadas de Administración y Monitoreo de Cámaras (Vigía).
Cubre: CRUD de zonas y cámaras, enmascaramiento RTSP, RBAC, stream de prueba MP4,
manejo de errores OpenCV y streaming MJPEG.
"""
import os
import time
import pytest
from app.models.user import User
from app.models.zone import Zone
from app.models.enums import UserRole, UserStatus
from app.core.security import get_password_hash
from app.cameras.camera_manager import camera_manager


@pytest.fixture(autouse=True)
def seed_cameras_users_and_zone(db):
    if not db.query(User).filter(User.email == "admin.cameras@example.com").first():
        admin = User(
            name="Admin Camaras",
            email="admin.cameras@example.com",
            password_hash=get_password_hash("CamPass123*"),
            role=UserRole.ADMIN,
            status=UserStatus.ACTIVE,
        )
        operator = User(
            name="Operador Camaras",
            email="operator.cameras@example.com",
            password_hash=get_password_hash("CamPass123*"),
            role=UserRole.OPERATOR,
            status=UserStatus.ACTIVE,
        )
        db.add_all([admin, operator])
        db.commit()

    if not db.query(Zone).filter(Zone.name == "Zona Cámaras Test").first():
        zone = Zone(name="Zona Cámaras Test", description="Zona de pruebas automatizadas")
        db.add(zone)
        db.commit()

    yield
    camera_manager.stop_all()


def get_token_for_user(client, email: str, password: str = "CamPass123*") -> str:
    res = client.post("/api/auth/login", json={"email": email, "password": password})
    assert res.status_code == 200
    return res.json()["access_token"]


def get_test_zone_id(client, token: str) -> int:
    res = client.get("/api/zones", headers={"Authorization": f"Bearer {token}"})
    assert res.status_code == 200
    return res.json()["items"][0]["id"]


def test_create_camera_as_admin(client):
    token = get_token_for_user(client, "admin.cameras@example.com")
    zone_id = get_test_zone_id(client, token)

    res = client.post(
        "/api/cameras",
        headers={"Authorization": f"Bearer {token}"},
        json={
            "zone_id": zone_id,
            "name": "CAM-01 Patio Norte",
            "source_type": "rtsp",
            "source": "rtsp://admin:Secreto123@192.168.1.50:554/ch0",
            "fps": 25,
            "captures_audio": False,
            "is_active": True,
        },
    )
    assert res.status_code == 201
    data = res.json()
    assert data["name"] == "CAM-01 Patio Norte"
    assert data["source_type"] == "rtsp"
    assert data["status"] == "disconnected"
    assert data["zone_id"] == zone_id


def test_create_camera_as_operator_forbidden(client):
    token = get_token_for_user(client, "operator.cameras@example.com")
    zone_id = get_test_zone_id(client, token)
    res = client.post(
        "/api/cameras",
        headers={"Authorization": f"Bearer {token}"},
        json={
            "zone_id": zone_id,
            "name": "Cámara No Autorizada",
            "source_type": "webcam",
            "source": "0",
            "fps": 15,
        },
    )
    assert res.status_code == 403


def test_list_cameras_and_credential_masking(client):
    admin_token = get_token_for_user(client, "admin.cameras@example.com")
    op_token = get_token_for_user(client, "operator.cameras@example.com")

    res_admin = client.get("/api/cameras", headers={"Authorization": f"Bearer {admin_token}"})
    assert res_admin.status_code == 200
    cam_admin = next(c for c in res_admin.json()["items"] if c["name"] == "CAM-01 Patio Norte")
    assert "Secreto123" in cam_admin["source"]

    res_op = client.get("/api/cameras", headers={"Authorization": f"Bearer {op_token}"})
    assert res_op.status_code == 200
    cam_op = next(c for c in res_op.json()["items"] if c["name"] == "CAM-01 Patio Norte")
    assert "******" in cam_op["source"]
    assert "Secreto123" not in cam_op["source"]


def test_update_camera_as_admin(client):
    admin_token = get_token_for_user(client, "admin.cameras@example.com")
    list_res = client.get("/api/cameras", headers={"Authorization": f"Bearer {admin_token}"})
    cam_id = list_res.json()["items"][0]["id"]

    update_res = client.put(
        f"/api/cameras/{cam_id}",
        headers={"Authorization": f"Bearer {admin_token}"},
        json={"fps": 20, "captures_audio": True},
    )
    assert update_res.status_code == 200
    assert update_res.json()["fps"] == 20
    assert update_res.json()["captures_audio"] is True


def test_mp4_test_stream_start_and_stop(client):
    """Valida stream de prueba MP4 sin alterar el enum video_source_type en BD."""
    admin_token = get_token_for_user(client, "admin.cameras@example.com")
    video_path = os.path.abspath("tests/test_video.mp4")

    start_res = client.post(
        "/api/cameras/test-mp4/start",
        headers={"Authorization": f"Bearer {admin_token}"},
        json={"video_path": video_path, "fps": 15},
    )
    assert start_res.status_code == 200
    assert start_res.json()["captura_activa"] is True

    time.sleep(0.4)

    stream_res = client.get("/api/cameras/test-mp4/stream?max_frames=1")
    assert stream_res.status_code == 200
    assert "multipart/x-mixed-replace" in stream_res.headers["content-type"]

    stop_res = client.post(
        "/api/cameras/test-mp4/stop",
        headers={"Authorization": f"Bearer {admin_token}"},
    )
    assert stop_res.status_code == 200


def test_invalid_source_error_handling(client):
    admin_token = get_token_for_user(client, "admin.cameras@example.com")
    zone_id = get_test_zone_id(client, admin_token)

    cam_res = client.post(
        "/api/cameras",
        headers={"Authorization": f"Bearer {admin_token}"},
        json={
            "zone_id": zone_id,
            "name": "Cámara RTSP Rota",
            "source_type": "rtsp",
            "source": "rtsp://127.0.0.1:59999/inexistente",
            "fps": 15,
        },
    )
    assert cam_res.status_code == 201
    cam_id = cam_res.json()["id"]

    start_res = client.post(
        f"/api/cameras/{cam_id}/start",
        headers={"Authorization": f"Bearer {admin_token}"},
    )
    assert start_res.status_code == 200
    time.sleep(0.2)

    status_res = client.get(
        f"/api/cameras/{cam_id}/status",
        headers={"Authorization": f"Bearer {admin_token}"},
    )
    assert status_res.status_code == 200
    assert status_res.json()["status"] in ["reconnecting", "disconnected", "online"]


def test_stream_endpoint_content_type(client):
    admin_token = get_token_for_user(client, "admin.cameras@example.com")
    list_res = client.get("/api/cameras", headers={"Authorization": f"Bearer {admin_token}"})
    cam_id = list_res.json()["items"][0]["id"]

    res = client.get(f"/api/cameras/{cam_id}/stream?token={admin_token}&max_frames=1")
    assert res.status_code == 200
    assert "multipart/x-mixed-replace" in res.headers["content-type"]
    assert len(res.content) > 0


def test_soft_delete_camera(client):
    admin_token = get_token_for_user(client, "admin.cameras@example.com")
    list_res = client.get("/api/cameras", headers={"Authorization": f"Bearer {admin_token}"})
    cam_id = list_res.json()["items"][0]["id"]

    del_res = client.delete(
        f"/api/cameras/{cam_id}",
        headers={"Authorization": f"Bearer {admin_token}"},
    )
    assert del_res.status_code == 200
    assert del_res.json()["is_active"] is False
    assert del_res.json()["status"] == "disconnected"
    assert del_res.json()["deleted_at"] is not None
