"""
Endpoints REST para la Administración y Transmisión de Cámaras en Vigía.
Roles: admin, operator, auditor.
"""
from typing import Optional
from fastapi import APIRouter, Depends, Query, Request, status, HTTPException
from fastapi.responses import StreamingResponse
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.dependencies.auth import get_current_active_user, require_roles
from app.models.user import User
from app.models.enums import UserRole, UserStatus, ConnectionStatus
from app.schemas.camera import (
    CameraCreate,
    CameraUpdate,
    CameraResponse,
    CameraListResponse,
    CameraStatusResponse,
    MP4TestStreamRequest,
)
from app.services.camera_service import CameraService
from app.cameras.camera_manager import camera_manager
from app.core.security import decode_token, is_token_revoked
from app.repositories.user_repository import UserRepository

router = APIRouter(prefix="/api/cameras", tags=["Gestión de Cámaras"])


@router.get(
    "",
    response_model=CameraListResponse,
    status_code=status.HTTP_200_OK,
    summary="Listar cámaras registradas",
    description="Permitido para admin, operator y auditor. Enmascara credenciales RTSP para no administradores.",
)
def list_cameras(
    page: int = Query(1, ge=1, description="Número de página"),
    size: int = Query(20, ge=1, le=100, description="Cantidad por página"),
    is_active: Optional[bool] = Query(None, description="Filtrar por cámara activa"),
    status_filter: Optional[ConnectionStatus] = Query(None, alias="status", description="Filtrar por estado (online, reconnecting, disconnected)"),
    zone_id: Optional[int] = Query(None, description="Filtrar por ID de zona"),
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db),
) -> CameraListResponse:
    service = CameraService(db)
    is_admin = current_user.role == UserRole.ADMIN
    return service.list_cameras(
        page=page,
        size=size,
        is_active=is_active,
        status_filter=status_filter,
        zone_id=zone_id,
        is_admin=is_admin,
    )


@router.post(
    "",
    response_model=CameraResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Registrar una nueva cámara",
    description="Exclusivo para admin. Registra una fuente webcam o rtsp asociada a una zona.",
)
def create_camera(
    body: CameraCreate,
    request: Request,
    current_user: User = Depends(require_roles([UserRole.ADMIN])),
    db: Session = Depends(get_db),
) -> CameraResponse:
    service = CameraService(db)
    client_ip = request.client.host if request.client else None
    return service.create_camera(body, current_user=current_user, client_ip=client_ip)


@router.post(
    "/test-mp4/start",
    response_model=CameraStatusResponse,
    status_code=status.HTTP_200_OK,
    summary="Iniciar stream de prueba con archivo MP4 local",
    description="Exclusivo para admin y operator. Reproduce un archivo MP4 en memoria (ID=-1) sin modificar el enum video_source_type de BD.",
)
def start_mp4_test_stream(
    body: MP4TestStreamRequest,
    current_user: User = Depends(require_roles([UserRole.ADMIN, UserRole.OPERATOR])),
) -> CameraStatusResponse:
    return CameraService.start_mp4_test_stream(body.video_path, fps=body.fps)


@router.post(
    "/test-mp4/stop",
    status_code=status.HTTP_200_OK,
    summary="Detener stream de prueba MP4",
    description="Detiene la reproducción en memoria del stream MP4 de prueba.",
)
def stop_mp4_test_stream(
    current_user: User = Depends(require_roles([UserRole.ADMIN, UserRole.OPERATOR])),
):
    camera_manager.stop_camera(-1)
    return {"message": "Stream de prueba MP4 detenido."}


@router.get(
    "/test-mp4/stream",
    status_code=status.HTTP_200_OK,
    summary="Visualizar stream MJPEG del archivo MP4 de prueba",
)
def stream_mp4_test(
    max_frames: Optional[int] = Query(None),
):
    return StreamingResponse(
        camera_manager.generate_mjpeg_stream(-1, max_frames=max_frames),
        media_type="multipart/x-mixed-replace; boundary=frame",
    )


@router.get(
    "/{camera_id}",
    response_model=CameraResponse,
    status_code=status.HTTP_200_OK,
    summary="Obtener detalle de una cámara por ID",
    description="Permitido para admin, operator y auditor.",
)
def get_camera_by_id(
    camera_id: int,
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db),
) -> CameraResponse:
    service = CameraService(db)
    is_admin = current_user.role == UserRole.ADMIN
    return service.get_by_id(camera_id, is_admin=is_admin)


@router.put(
    "/{camera_id}",
    response_model=CameraResponse,
    status_code=status.HTTP_200_OK,
    summary="Actualizar información de una cámara",
    description="Exclusivo para admin.",
)
def update_camera(
    camera_id: int,
    body: CameraUpdate,
    request: Request,
    current_user: User = Depends(require_roles([UserRole.ADMIN])),
    db: Session = Depends(get_db),
) -> CameraResponse:
    service = CameraService(db)
    client_ip = request.client.host if request.client else None
    return service.update_camera(camera_id, body, current_user=current_user, client_ip=client_ip)


@router.delete(
    "/{camera_id}",
    response_model=CameraResponse,
    status_code=status.HTTP_200_OK,
    summary="Desactivar una cámara (borrado lógico)",
    description="Exclusivo para admin. Detiene la captura si está activa y marca is_active=False y deleted_at.",
)
def delete_camera(
    camera_id: int,
    request: Request,
    current_user: User = Depends(require_roles([UserRole.ADMIN])),
    db: Session = Depends(get_db),
) -> CameraResponse:
    service = CameraService(db)
    client_ip = request.client.host if request.client else None
    return service.soft_delete_camera(camera_id, current_user=current_user, client_ip=client_ip)


@router.get(
    "/{camera_id}/status",
    response_model=CameraStatusResponse,
    status_code=status.HTTP_200_OK,
    summary="Consultar estado y telemetría de la cámara",
    description="Devuelve estado (online, reconnecting, disconnected), FPS y latencia real.",
)
def get_camera_status(
    camera_id: int,
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db),
) -> CameraStatusResponse:
    service = CameraService(db)
    return service.get_status(camera_id)


@router.post(
    "/{camera_id}/start",
    response_model=CameraStatusResponse,
    status_code=status.HTTP_200_OK,
    summary="Iniciar captura y procesamiento de video",
    description="Exclusivo para admin y operator.",
)
def start_camera(
    camera_id: int,
    request: Request,
    current_user: User = Depends(require_roles([UserRole.ADMIN, UserRole.OPERATOR])),
    db: Session = Depends(get_db),
) -> CameraStatusResponse:
    service = CameraService(db)
    client_ip = request.client.host if request.client else None
    return service.start_camera(camera_id, current_user=current_user, client_ip=client_ip)


@router.post(
    "/{camera_id}/stop",
    response_model=CameraStatusResponse,
    status_code=status.HTTP_200_OK,
    summary="Detener captura de video",
    description="Exclusivo para admin y operator.",
)
def stop_camera(
    camera_id: int,
    request: Request,
    current_user: User = Depends(require_roles([UserRole.ADMIN, UserRole.OPERATOR])),
    db: Session = Depends(get_db),
) -> CameraStatusResponse:
    service = CameraService(db)
    client_ip = request.client.host if request.client else None
    return service.stop_camera(camera_id, current_user=current_user, client_ip=client_ip)


@router.get(
    "/{camera_id}/stream",
    status_code=status.HTTP_200_OK,
    summary="Transmisión en vivo MJPEG",
    description="Transmite el flujo de video en tiempo real. Admite token Bearer por query param ?token=...",
)
def stream_camera(
    camera_id: int,
    token: Optional[str] = Query(None, description="Token JWT para tags de imagen"),
    max_frames: Optional[int] = Query(None, description="Límite opcional de fotogramas a transmitir"),
    db: Session = Depends(get_db),
):
    service = CameraService(db)
    service.get_by_id(camera_id)

    if token:
        try:
            if is_token_revoked(token):
                raise HTTPException(status_code=401, detail="Token revocado")
            payload = decode_token(token)
            user_id = payload.get("user_id")
            user = UserRepository(db).get_by_id(user_id)
            if not user or user.status != UserStatus.ACTIVE or user.deleted_at is not None:
                raise HTTPException(status_code=401, detail="Usuario inactivo o no encontrado")
        except Exception:
            raise HTTPException(status_code=401, detail="Token inválido o expirado para streaming")

    return StreamingResponse(
        camera_manager.generate_mjpeg_stream(camera_id, max_frames=max_frames),
        media_type="multipart/x-mixed-replace; boundary=frame",
    )
