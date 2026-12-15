"""Gestor de conexiones WebSockets para alertas en tiempo real y telemetría de cámaras."""
from app.websockets.manager import ws_manager, WebSocketManager

__all__ = ["ws_manager", "WebSocketManager"]
