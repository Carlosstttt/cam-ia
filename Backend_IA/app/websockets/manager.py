"""
Gestor centralizado de conexiones WebSocket para alertas en tiempo real
y monitoreo de estado de cámaras (Vigía).
Soporta emisión segura tanto desde corrutinas async como desde hilos en segundo plano.
"""
import asyncio
import json
import threading
from datetime import datetime, timezone
from typing import Dict, Set, Any, Optional
from fastapi import WebSocket


class WebSocketManager:
    def __init__(self):
        self._lock = threading.Lock()
        self.alert_connections: Set[WebSocket] = set()
        self.camera_connections: Dict[int, Set[WebSocket]] = {}
        self._loop: Optional[asyncio.AbstractEventLoop] = None

    def set_event_loop(self, loop: asyncio.AbstractEventLoop):
        """Registra el event loop principal de FastAPI para envíos cross-thread."""
        self._loop = loop

    async def connect_alerts(self, websocket: WebSocket):
        await websocket.accept()
        with self._lock:
            if self._loop is None:
                self._loop = asyncio.get_running_loop()
            self.alert_connections.add(websocket)

    def disconnect_alerts(self, websocket: WebSocket):
        with self._lock:
            self.alert_connections.discard(websocket)

    async def connect_camera(self, camera_id: int, websocket: WebSocket):
        await websocket.accept()
        with self._lock:
            if self._loop is None:
                self._loop = asyncio.get_running_loop()
            if camera_id not in self.camera_connections:
                self.camera_connections[camera_id] = set()
            self.camera_connections[camera_id].add(websocket)

    def disconnect_camera(self, camera_id: int, websocket: WebSocket):
        with self._lock:
            if camera_id in self.camera_connections:
                self.camera_connections[camera_id].discard(websocket)
                if not self.camera_connections[camera_id]:
                    del self.camera_connections[camera_id]

    async def broadcast_alert(self, payload: Dict[str, Any]):
        """Envía una notificación JSON a todos los clientes suscritos a /ws/alerts."""
        payload.setdefault("timestamp", datetime.now(timezone.utc).isoformat())
        message = json.dumps(payload, default=str)

        with self._lock:
            targets = list(self.alert_connections)

        dead = []
        for ws in targets:
            try:
                await ws.send_text(message)
            except Exception:
                dead.append(ws)

        if dead:
            with self._lock:
                for ws in dead:
                    self.alert_connections.discard(ws)

    async def broadcast_camera_event(self, camera_id: int, payload: Dict[str, Any]):
        """Envía eventos de estado/detección a clientes suscritos a /ws/cameras/{id}."""
        payload.setdefault("camera_id", camera_id)
        payload.setdefault("timestamp", datetime.now(timezone.utc).isoformat())
        message = json.dumps(payload, default=str)

        with self._lock:
            targets = list(self.camera_connections.get(camera_id, set()))

        dead = []
        for ws in targets:
            try:
                await ws.send_text(message)
            except Exception:
                dead.append(ws)

        if dead:
            with self._lock:
                conns = self.camera_connections.get(camera_id)
                if conns:
                    for ws in dead:
                        conns.discard(ws)

    def broadcast_alert_sync(self, payload: Dict[str, Any]):
        """Versión thread-safe para emitir alertas desde hilos OpenCV o workers."""
        if self._loop and self._loop.is_running():
            asyncio.run_coroutine_threadsafe(self.broadcast_alert(payload), self._loop)

    def broadcast_camera_event_sync(self, camera_id: int, payload: Dict[str, Any]):
        """Versión thread-safe para emitir eventos de cámara desde hilos OpenCV."""
        if self._loop and self._loop.is_running():
            asyncio.run_coroutine_threadsafe(self.broadcast_camera_event(camera_id, payload), self._loop)


ws_manager = WebSocketManager()
