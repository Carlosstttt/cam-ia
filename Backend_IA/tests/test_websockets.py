"""
Pruebas automatizadas para WebSockets en tiempo real (/ws/alerts y /ws/cameras/{id}).
"""
import pytest
from app.models.user import User
from app.models.enums import UserRole, UserStatus
from app.core.security import get_password_hash


@pytest.fixture(autouse=True)
def seed_ws_user(db):
    if not db.query(User).filter(User.email == "ws.user@example.com").first():
        db.add(User(
            name="Usuario WS",
            email="ws.user@example.com",
            password_hash=get_password_hash("WsPass123*"),
            role=UserRole.OPERATOR,
            status=UserStatus.ACTIVE,
        ))
        db.commit()


def test_websocket_alerts_and_camera_auth(client):
    login_res = client.post("/api/auth/login", json={"email": "ws.user@example.com", "password": "WsPass123*"})
    token = login_res.json()["access_token"]

    # Sin token debe cerrarse la conexión
    with pytest.raises(Exception):
        with client.websocket_connect("/ws/alerts"):
            pass

    # Con token válido en /ws/alerts
    with client.websocket_connect(f"/ws/alerts?token={token}") as ws:
        welcome = ws.receive_json()
        assert welcome["event"] == "connected"
        assert welcome["channel"] == "alerts"
        ws.send_text("ping")
        pong = ws.receive_json()
        assert pong["event"] == "pong"

    # Con token válido en /ws/cameras/1
    with client.websocket_connect(f"/ws/cameras/1?token={token}") as ws_cam:
        status_msg = ws_cam.receive_json()
        assert status_msg["event"] == "camera_status"
        assert status_msg["camera_id"] == 1
