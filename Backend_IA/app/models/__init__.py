"""
Módulo centralizado de Modelos ORM de SQLAlchemy — Esquema Vigía (12 tablas, 10 enums).
Exporta todas las entidades para facilitar su importación y configuración de migraciones.
"""
from app.core.database import Base
from app.models.enums import (
    UserRole,
    UserStatus,
    VideoSourceType,
    HardwareConnectionType,
    ConnectionStatus,
    SeverityLevel,
    ReviewStatus,
    EvidenceType,
    ContactType,
    NotificationStatus,
)
from app.models.user import User, TermsAndConditions, TermsAcceptance
from app.models.zone import Zone
from app.models.camera import Camera
from app.models.siren import Siren
from app.models.incident_category import IncidentCategory
from app.models.incident import Incident
from app.models.evidence import Evidence
from app.models.emergency_contact import EmergencyContact
from app.models.notification import Notification
from app.models.protocol import Protocol

__all__ = [
    "Base",
    "UserRole",
    "UserStatus",
    "VideoSourceType",
    "HardwareConnectionType",
    "ConnectionStatus",
    "SeverityLevel",
    "ReviewStatus",
    "EvidenceType",
    "ContactType",
    "NotificationStatus",
    "User",
    "TermsAndConditions",
    "TermsAcceptance",
    "Zone",
    "Camera",
    "Siren",
    "IncidentCategory",
    "Incident",
    "Evidence",
    "EmergencyContact",
    "Notification",
    "Protocol",
]
