"""
Endpoints WebSocket en tiempo real para alertas y estado de cámaras (Vigía).
WS /ws/alerts
WS /ws/cameras/{camera_id}
"""
from typing import Optional
import jwt
from fastapi import APIRouter, Depends, WebSocket, WebSocketDisconnect, Query, status
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.core.security import decode_token, is_token_revoked
from app.models.enums import UserStatus
from app.repositories.user_repository import UserRepository
from app.websockets.manager import ws_manager
from app.cameras.camera_manager import camera_manager

router = APIRouter(tags=["WebSockets Tiempo Real"])


def _validate_ws_token(token: Optional[str], db: Session) -> Optional[dict]:
    """Valida el token JWT suministrado por query param (?token=...) en conexiones WebSocket."""
    if not token or is_token_revoked(token):
        return None
    try:
        payload = decode_token(token)
        if payload.get("type") != "access":
            return None
        user_id = payload.get("user_id")
        if not user_id:
            return None
        user = UserRepository(db).get_by_id(user_id)
        if not user or user.status != UserStatus.ACTIVE or user.deleted_at is not None:
            return None
        return {"user_id": user.id, "email": user.email, "role": user.role.value}
    except jwt.PyJWTError:
        return None


@router.websocket("/ws/alerts")
async def websocket_alerts(
    websocket: WebSocket,
    token: Optional[str] = Query(None, description="Token JWT de acceso"),
    db: Session = Depends(get_db),
):
    """Canal en tiempo real para incidentes, activación/silenciado de alarmas y sirenas."""
    user_info = _validate_ws_token(token, db)
    if not user_info:
        await websocket.close(code=status.WS_1008_POLICY_VIOLATION)
        return

    await ws_manager.connect_alerts(websocket)
    try:
        await websocket.send_json({
            "event": "connected",
            "channel": "alerts",
            "user": user_info["email"],
            "role": user_info["role"],
        })
        while True:
            msg = await websocket.receive_text()
            if msg.strip().lower() == "ping":
                await websocket.send_json({"event": "pong"})
    except WebSocketDisconnect:
        ws_manager.disconnect_alerts(websocket)
    except Exception:
        ws_manager.disconnect_alerts(websocket)


@router.websocket("/ws/cameras/{camera_id}")
async def websocket_camera(
    websocket: WebSocket,
    camera_id: int,
    token: Optional[str] = Query(None, description="Token JWT de acceso"),
    db: Session = Depends(get_db),
):
    """Canal en tiempo real para estado de conexión y telemetría de una cámara."""
    user_info = _validate_ws_token(token, db)
    if not user_info:
        await websocket.close(code=status.WS_1008_POLICY_VIOLATION)
        return

    await ws_manager.connect_camera(camera_id, websocket)
    try:
        telemetry = camera_manager.get_status(camera_id)
        await websocket.send_json({
            "event": "camera_status",
            "camera_id": camera_id,
            "status": telemetry["status"].value if hasattr(telemetry["status"], "value") else str(telemetry["status"]),
            "fps_actual": telemetry["fps_actual"],
            "latencia_ms": telemetry["latencia_ms"],
            "captura_activa": telemetry["captura_activa"],
        })
        while True:
            msg = await websocket.receive_text()
            if msg.strip().lower() == "ping":
                await websocket.send_json({"event": "pong", "camera_id": camera_id})
    except WebSocketDisconnect:
        ws_manager.disconnect_camera(camera_id, websocket)
    except Exception:
        ws_manager.disconnect_camera(camera_id, websocket)
