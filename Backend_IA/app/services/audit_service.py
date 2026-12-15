"""
Servicio centralizado de Auditoría y Logs Técnicos del Backend (RNF-08).
Según el diseño Vigía, los eventos de seguridad, desconexiones de hardware
y fallos de envío se registran en archivos de log del backend sin tabla en BD.
"""
import logging
import os
from datetime import datetime, timezone
from typing import Optional, Any

os.makedirs("logs", exist_ok=True)

_logger = logging.getLogger("vigia.security")
if not _logger.handlers:
    _logger.setLevel(logging.INFO)
    _handler = logging.FileHandler(os.path.join("logs", "vigia_security.log"), encoding="utf-8")
    _formatter = logging.Formatter("%(asctime)s | %(levelname)s | %(message)s")
    _handler.setFormatter(_formatter)
    _logger.addHandler(_handler)


class AuditService:
    @staticmethod
    def log_event(
        db: Optional[Any] = None,
        accion: str = "",
        entidad: str = "",
        entidad_id: Optional[int] = None,
        usuario_id: Optional[int] = None,
        detalles: Optional[str] = None,
        ip_origen: Optional[str] = None,
    ) -> dict:
        """Registra un evento estructurado de seguridad/operación en archivo de log."""
        record = {
            "timestamp": datetime.now(timezone.utc).isoformat(),
            "action": accion,
            "entity": entidad,
            "entity_id": entidad_id,
            "user_id": usuario_id,
            "ip": ip_origen,
            "details": detalles,
        }
        _logger.info(
            "action=%s entity=%s entity_id=%s user_id=%s ip=%s details=%s",
            accion,
            entidad,
            entidad_id,
            usuario_id,
            ip_origen,
            detalles,
        )
        return record
