"""
Enumeraciones estandarizadas del sistema Vigía según database/vigia.dbml.
Define los 10 enums exactos de PostgreSQL.
"""
from enum import Enum
from sqlalchemy import Enum as SQLEnum


def pg_enum(enum_cls, name: str) -> SQLEnum:
    """Crea un tipo Enum de SQLAlchemy usando los valores en minúsculas del DBML."""
    return SQLEnum(
        enum_cls,
        name=name,
        values_callable=lambda obj: [e.value for e in obj],
    )


class UserRole(str, Enum):
    """Roles de acceso de los usuarios en la plataforma (RF-21)."""
    ADMIN = "admin"
    OPERATOR = "operator"
    AUDITOR = "auditor"


class UserStatus(str, Enum):
    """Estado operativo de la cuenta de usuario (borrado lógico)."""
    ACTIVE = "active"
    INACTIVE = "inactive"


class VideoSourceType(str, Enum):
    """Tipo de fuente de entrada de video para cámaras monitoreadas (RF-04)."""
    WEBCAM = "webcam"
    RTSP = "rtsp"


class HardwareConnectionType(str, Enum):
    """Tipo de interfaz física o inalámbrica para comunicación con Arduino (RF-08)."""
    SERIAL = "serial"
    BLUETOOTH = "bluetooth"


class ConnectionStatus(str, Enum):
    """Estado operativo en vivo de cámaras y sirenas en el dashboard (RNF-08, RNF-09, RNF-13)."""
    ONLINE = "online"
    RECONNECTING = "reconnecting"
    DISCONNECTED = "disconnected"


class SeverityLevel(str, Enum):
    """Nivel de gravedad asignado a cada categoría de incidente (RF-19)."""
    LOW = "low"
    MEDIUM = "medium"
    HIGH = "high"
    CRITICAL = "critical"


class ReviewStatus(str, Enum):
    """Estado de revisión humana de un incidente confirmado por la IA (RF-20)."""
    PENDING = "pending"
    CONFIRMED = "confirmed"
    FALSE_POSITIVE = "false_positive"
    SYSTEM_TEST = "system_test"


class EvidenceType(str, Enum):
    """Tipo de archivo forense almacenado como evidencia de un incidente (RF-06)."""
    IMAGE = "image"
    VIDEO = "video"
    AUDIO = "audio"


class ContactType(str, Enum):
    """Clasificación de los contactos de emergencia registrados (RF-14)."""
    POLICE = "police"
    MEDICAL_BRIGADE = "medical_brigade"
    EXECUTIVE = "executive"
    GUARD = "guard"
    OTHER = "other"


class NotificationStatus(str, Enum):
    """Resultado del despacho de una notificación por correo electrónico (RF-10)."""
    SENT = "sent"
    FAILED = "failed"
