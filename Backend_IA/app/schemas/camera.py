"""
Esquemas Pydantic para la gestión y monitoreo de Cámaras en Vigía.
Fiel a la tabla `cameras` de database/vigia.dbml.
"""
from datetime import datetime
from typing import Optional, List
import re
from pydantic import BaseModel, Field, ConfigDict
from app.models.enums import VideoSourceType, ConnectionStatus


def mask_rtsp_credentials(url: str) -> str:
    """Enmascara contraseñas en URLs RTSP para seguridad (ej. rtsp://user:******@host)."""
    if "rtsp://" in url and "@" in url:
        return re.sub(r"://([^:@]+):([^@]+)@", r"://\1:******@", url)
    return url


class CameraBase(BaseModel):
    zone_id: int = Field(..., ge=1, description="ID de la zona física a la que pertenece la cámara", examples=[1])
    name: str = Field(..., min_length=2, max_length=100, examples=["CAM-01 Patio"])
    source_type: VideoSourceType = Field(..., description="Tipo de entrada: webcam o rtsp", examples=[VideoSourceType.WEBCAM])
    source: str = Field(..., min_length=1, max_length=500, description="Índice webcam ('0') o URL RTSP", examples=["0"])
    fps: int = Field(default=15, ge=15, le=30, description="Tasa de FPS configurada (15 a 30)", examples=[15])
    captures_audio: bool = Field(default=False, description="Indica si captura audio ambiental")
    is_active: bool = Field(default=True)


class CameraCreate(CameraBase):
    pass


class CameraUpdate(BaseModel):
    zone_id: Optional[int] = Field(None, ge=1)
    name: Optional[str] = Field(None, min_length=2, max_length=100)
    source_type: Optional[VideoSourceType] = None
    source: Optional[str] = Field(None, min_length=1, max_length=500)
    fps: Optional[int] = Field(None, ge=15, le=30)
    captures_audio: Optional[bool] = None
    is_active: Optional[bool] = None


class CameraResponse(BaseModel):
    id: int
    zone_id: int
    name: str
    source_type: VideoSourceType
    source: str
    fps: int
    captures_audio: bool
    status: ConnectionStatus
    is_active: bool
    created_at: datetime
    updated_at: datetime
    deleted_at: Optional[datetime] = None

    model_config = ConfigDict(from_attributes=True)


class CameraStatusResponse(BaseModel):
    id: int
    name: str
    status: ConnectionStatus
    is_active: bool
    fps_actual: float
    latencia_ms: float
    frames_procesados: int
    reconexiones: int
    captura_activa: bool
    ultimo_error: Optional[str] = None


class CameraListResponse(BaseModel):
    items: List[CameraResponse]
    total: int
    page: int
    size: int
    pages: int


class MP4TestStreamRequest(BaseModel):
    video_path: str = Field(..., min_length=1, examples=["tests/test_video.mp4"])
    fps: int = Field(default=15, ge=15, le=30)
