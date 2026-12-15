"""
Servicio y Adaptador de Hardware para Sirenas Físicas Arduino (Serial / Bluetooth).
RF-08, RF-12, RNF-08, RNF-09.
"""
import math
from typing import Optional, List
from fastapi import HTTPException, status
from sqlalchemy.orm import Session

from app.models.user import User
from app.models.siren import Siren
from app.models.enums import ConnectionStatus, HardwareConnectionType
from app.schemas.siren import (
    SirenCreate,
    SirenUpdate,
    SirenResponse,
    SirenListResponse,
    SirenCommandResponse,
)
from app.repositories.siren_repository import SirenRepository
from app.repositories.zone_repository import ZoneRepository
from app.services.audit_service import AuditService
from app.websockets.manager import ws_manager


class ArduinoSirenAdapter:
    """
    Adaptador seguro para envío de comandos ON/OFF a microcontrolador Arduino
    por puerto serie (USB/UART o COM virtual Bluetooth).
    Si pyserial no está instalado o no hay puerto físico conectado, opera en modo
    lógico/simulado seguro registrando el detalle técnico en los logs del backend.
    """

    @staticmethod
    def send_command(siren: Siren, command: str) -> tuple[ConnectionStatus, str, str]:
        """Retorna (nuevo_estado, hardware_mode, detalle)."""
        target_port = siren.port
        if not target_port:
            msg = f"Sin puerto COM configurado; comando '{command}' emitido en modo lógico."
            AuditService.log_event(
                accion="SIREN_LOGICAL_COMMAND",
                entidad="sirens",
                entidad_id=siren.id,
                detalles=msg,
            )
            return ConnectionStatus.ONLINE, "logical_adapter", msg

        try:
            import serial  # type: ignore
            with serial.Serial(target_port, baudrate=9600, timeout=1.5) as ser:
                ser.write(f"{command}\n".encode("ascii"))
            msg = f"Comando '{command}' enviado por puerto '{target_port}' ({siren.connection_type.value})."
            return ConnectionStatus.ONLINE, "physical_serial", msg
        except ImportError:
            msg = f"Librería pyserial no instalada; comando '{command}' ejecutado en adaptador lógico ({target_port})."
            AuditService.log_event(
                accion="SIREN_ADAPTER_FALLBACK",
                entidad="sirens",
                entidad_id=siren.id,
                detalles=msg,
            )
            return ConnectionStatus.ONLINE, "logical_adapter", msg
        except Exception as exc:
            msg = f"Fallo de comunicación con Arduino en '{target_port}': {exc}"
            AuditService.log_event(
                accion="SIREN_HARDWARE_ERROR",
                entidad="sirens",
                entidad_id=siren.id,
                detalles=msg,
            )
            return ConnectionStatus.DISCONNECTED, "hardware_error", msg


class SirenService:
    def __init__(self, db: Session):
        self.db = db
        self.repo = SirenRepository(db)
        self.zone_repo = ZoneRepository(db)

    def list_sirens(
        self,
        page: int = 1,
        size: int = 20,
        zone_id: Optional[int] = None,
        is_active: Optional[bool] = None,
    ) -> SirenListResponse:
        page = max(1, page)
        size = max(1, min(100, size))
        skip = (page - 1) * size
        items, total = self.repo.get_paginated(skip=skip, limit=size, zone_id=zone_id, is_active=is_active)
        pages = math.ceil(total / size) if total > 0 else 1
        return SirenListResponse(
            items=[SirenResponse.model_validate(s) for s in items],
            total=total,
            page=page,
            size=size,
            pages=pages,
        )

    def get_by_id(self, siren_id: int) -> SirenResponse:
        siren = self.repo.get_by_id(siren_id)
        if not siren:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=f"Sirena {siren_id} no encontrada.")
        return SirenResponse.model_validate(siren)

    def create_siren(self, data: SirenCreate, current_user: User, client_ip: Optional[str] = None) -> SirenResponse:
        if data.zone_id is not None:
            zone = self.zone_repo.get_by_id(data.zone_id)
            if not zone or not zone.is_active:
                raise HTTPException(status_code=404, detail=f"Zona {data.zone_id} no encontrada o inactiva.")
        if self.repo.get_by_name(data.name):
            raise HTTPException(status_code=400, detail=f"Ya existe una sirena con nombre '{data.name}'.")

        siren = self.repo.create(data)
        AuditService.log_event(
            accion="CREAR_SIRENA",
            entidad="sirens",
            entidad_id=siren.id,
            usuario_id=current_user.id,
            detalles=f"Sirena '{siren.name}' ({siren.connection_type.value}) registrada.",
            ip_origen=client_ip,
        )
        return SirenResponse.model_validate(siren)

    def update_siren(
        self,
        siren_id: int,
        data: SirenUpdate,
        current_user: User,
        client_ip: Optional[str] = None,
    ) -> SirenResponse:
        siren = self.repo.get_by_id(siren_id)
        if not siren:
            raise HTTPException(status_code=404, detail=f"Sirena {siren_id} no encontrada.")
        if data.zone_id is not None:
            zone = self.zone_repo.get_by_id(data.zone_id)
            if not zone or not zone.is_active:
                raise HTTPException(status_code=404, detail=f"Zona {data.zone_id} no encontrada o inactiva.")
        if data.name and data.name != siren.name:
            existing = self.repo.get_by_name(data.name)
            if existing and existing.id != siren.id:
                raise HTTPException(status_code=400, detail=f"Ya existe otra sirena con nombre '{data.name}'.")

        updated = self.repo.update(siren, data)
        AuditService.log_event(
            accion="ACTUALIZAR_SIRENA",
            entidad="sirens",
            entidad_id=updated.id,
            usuario_id=current_user.id,
            detalles=f"Sirena '{updated.name}' actualizada.",
            ip_origen=client_ip,
        )
        return SirenResponse.model_validate(updated)

    def soft_delete_siren(self, siren_id: int, current_user: User, client_ip: Optional[str] = None) -> SirenResponse:
        siren = self.repo.get_by_id(siren_id)
        if not siren:
            raise HTTPException(status_code=404, detail=f"Sirena {siren_id} no encontrada.")
        deleted = self.repo.soft_delete(siren)
        AuditService.log_event(
            accion="DESACTIVAR_SIRENA",
            entidad="sirens",
            entidad_id=deleted.id,
            usuario_id=current_user.id,
            detalles=f"Sirena '{deleted.name}' desactivada.",
            ip_origen=client_ip,
        )
        return SirenResponse.model_validate(deleted)

    def trigger_siren(
        self,
        siren_id: int,
        action: str,
        user_id: Optional[int] = None,
    ) -> SirenCommandResponse:
        siren = self.repo.get_by_id(siren_id)
        if not siren or not siren.is_active:
            raise HTTPException(status_code=404, detail=f"Sirena {siren_id} no encontrada o inactiva.")

        cmd = "ON" if action == "activate" else "OFF"
        new_status, mode, detail = ArduinoSirenAdapter.send_command(siren, cmd)
        self.repo.update_status(siren, new_status)

        ws_manager.broadcast_alert_sync({
            "event": "siren_state_changed",
            "siren_id": siren.id,
            "siren_name": siren.name,
            "action": action,
            "status": new_status.value,
            "hardware_mode": mode,
        })

        AuditService.log_event(
            accion=f"SIRENA_{cmd}",
            entidad="sirens",
            entidad_id=siren.id,
            usuario_id=user_id,
            detalles=detail,
        )

        return SirenCommandResponse(
            siren_id=siren.id,
            name=siren.name,
            action=action,
            status=new_status,
            hardware_mode=mode,
            detail=detail,
        )

    def trigger_for_zone(self, zone_id: Optional[int], action: str, user_id: Optional[int] = None) -> List[SirenCommandResponse]:
        """Activa o silencia todas las sirenas activas de una zona (y generales)."""
        sirens = self.repo.get_active_for_zone(zone_id)
        responses = []
        for s in sirens:
            responses.append(self.trigger_siren(s.id, action=action, user_id=user_id))
        return responses
