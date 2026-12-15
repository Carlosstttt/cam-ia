"""
Esquemas Pydantic para la tabla `sirens` de Vigía (RF-08, RF-12).
"""
from datetime import datetime
from typing import Optional, List
from pydantic import BaseModel, Field, ConfigDict
from app.models.enums import HardwareConnectionType, ConnectionStatus


class SirenBase(BaseModel):
    zone_id: Optional[int] = Field(None, ge=1, description="Zona asignada; NULL indica sirena general del recinto")
    name: str = Field(..., min_length=2, max_length=100, examples=["Sirena Central Arduino"])
    connection_type: HardwareConnectionType = Field(..., examples=[HardwareConnectionType.SERIAL])
    port: Optional[str] = Field(None, max_length=50, examples=["COM3"])
    bluetooth_address: Optional[str] = Field(None, max_length=17, examples=["98:D3:31:F5:2A:10"])
    is_active: bool = Field(default=True)


class SirenCreate(SirenBase):
    pass


class SirenUpdate(BaseModel):
    zone_id: Optional[int] = Field(None, ge=1)
    name: Optional[str] = Field(None, min_length=2, max_length=100)
    connection_type: Optional[HardwareConnectionType] = None
    port: Optional[str] = Field(None, max_length=50)
    bluetooth_address: Optional[str] = Field(None, max_length=17)
    is_active: Optional[bool] = None


class SirenResponse(BaseModel):
    id: int
    zone_id: Optional[int] = None
    name: str
    connection_type: HardwareConnectionType
    port: Optional[str] = None
    bluetooth_address: Optional[str] = None
    status: ConnectionStatus
    is_active: bool
    created_at: datetime
    updated_at: datetime
    deleted_at: Optional[datetime] = None

    model_config = ConfigDict(from_attributes=True)


class SirenListResponse(BaseModel):
    items: List[SirenResponse]
    total: int
    page: int
    size: int
    pages: int


class SirenCommandResponse(BaseModel):
    siren_id: int
    name: str
    action: str
    status: ConnectionStatus
    hardware_mode: str
    detail: str
