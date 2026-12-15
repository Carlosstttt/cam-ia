"""
Punto de Entrada Principal de la Aplicación FastAPI — Vigía.
Sistema de Detección de Violencia, Pánico y Asistencia mediante IA.
"""
import asyncio
import os
from contextlib import asynccontextmanager
from fastapi import FastAPI, status
from fastapi.middleware.cors import CORSMiddleware

from app.core.config import settings
from app.routers import (
    health,
    auth,
    users,
    zones,
    cameras,
    ai,
    stats,
    incidents,
    evidence,
    contacts,
    sirens,
    protocols,
    terms,
    websockets,
)
from app.cameras.camera_manager import camera_manager
from app.websockets.manager import ws_manager
from app.workers.background_worker import background_worker


@asynccontextmanager
async def lifespan(app: FastAPI):
    """
    Ciclo de vida de la aplicación:
    Inicializa almacenamiento, logs, workers y event loop para WebSockets.
    """
    os.makedirs(settings.STORAGE_DIR, exist_ok=True)
    os.makedirs(settings.EVIDENCES_IMAGES_DIR, exist_ok=True)
    os.makedirs(settings.EVIDENCES_VIDEOS_DIR, exist_ok=True)
    os.makedirs(settings.EVIDENCES_AUDIO_DIR, exist_ok=True)
    os.makedirs(settings.BACKUPS_DIR, exist_ok=True)
    os.makedirs("logs", exist_ok=True)

    ws_manager.set_event_loop(asyncio.get_running_loop())
    background_worker.start()

    print(f"[*] Directorios de almacenamiento verificados: {settings.STORAGE_DIR}")
    print(f"[*] Servidor iniciado en modo: {settings.APP_ENV} | Debug: {settings.DEBUG}")

    yield

    print("[*] Cerrando servidor y liberando recursos...")
    camera_manager.stop_all()
    background_worker.shutdown(wait=False)


app = FastAPI(
    title=settings.APP_NAME,
    version=settings.APP_VERSION,
    description="""
    ## Backend Vigía — Sistema de Detección de Violencia, Pánico y Asistencia con IA

    API REST y WebSockets en tiempo real:
    - **Autenticación y Usuarios**: JWT + roles (`admin`, `operator`, `auditor`) y Términos versionados.
    - **Infraestructura**: Zonas, Cámaras (Webcam/RTSP + pruebas MP4) y Sirenas Arduino (Serial/Bluetooth).
    - **Inteligencia Artificial**: Ultralytics YOLOv8n, Google MediaPipe Pose y detectores temporales/heurísticos.
    - **Incidentes, Evidencias y Alertas**: Registro automático en PostgreSQL, capturas/clips privados, SMTP, WebSockets y vistas estadísticas.
    """,
    lifespan=lifespan,
    docs_url="/docs",
    redoc_url="/redoc",
    openapi_url="/openapi.json",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.CORS_ORIGINS if isinstance(settings.CORS_ORIGINS, list) else ["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Enrutadores REST y WebSocket
app.include_router(health.router)
app.include_router(auth.router)
app.include_router(users.router)
app.include_router(zones.router)
app.include_router(cameras.router)
app.include_router(ai.router)
app.include_router(incidents.router)
app.include_router(evidence.router)
app.include_router(contacts.router)
app.include_router(sirens.router)
app.include_router(protocols.router)
app.include_router(terms.router)
app.include_router(stats.router)
app.include_router(websockets.router)


@app.get("/", tags=["Información General"], status_code=status.HTTP_200_OK)
def root():
    return {
        "sistema": settings.APP_NAME,
        "version": settings.APP_VERSION,
        "entorno": settings.APP_ENV,
        "estado": "operativo",
        "documentacion_swagger": "/docs",
        "documentacion_redoc": "/redoc",
        "salud_servicio": "/health",
        "preparacion_servicio": "/health/ready",
    }


if __name__ == "__main__":
    import uvicorn
    uvicorn.run(
        "app.main:app",
        host=settings.HOST,
        port=settings.PORT,
        reload=settings.DEBUG,
    )
