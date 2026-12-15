"""
Pruebas unitarias y de integración de la Base de Datos — Esquema Vigía (12 tablas, 10 enums).
"""
from decimal import Decimal
import pytest
from sqlalchemy.exc import IntegrityError
from app.core.database import Base
from app.models import (
    User, TermsAndConditions, TermsAcceptance, Zone, Camera, Siren,
    IncidentCategory, Incident, Evidence, EmergencyContact, Notification, Protocol,
    UserRole, UserStatus, VideoSourceType, HardwareConnectionType, ConnectionStatus,
    SeverityLevel, ReviewStatus, EvidenceType, ContactType, NotificationStatus,
)


def test_models_table_creation():
    """Verifica que las 12 tablas exactas de Vigía existan en los metadatos."""
    expected_tables = {
        "users", "terms_and_conditions", "terms_acceptances",
        "zones", "cameras", "sirens",
        "incident_categories", "incidents", "evidence",
        "emergency_contacts", "notifications", "protocols",
    }
    tables = set(Base.metadata.tables.keys())
    assert expected_tables == tables


def test_initial_incident_categories_seeded(db):
    """Verifica que las 5 categorías iniciales de Vigía existan."""
    codes = {c.code for c in db.query(IncidentCategory).all()}
    assert {
        "PHYSICAL_ASSAULT", "ARMED_ASSAULT", "WEAPON_DETECTED",
        "SUSPICIOUS_BEHAVIOR", "ACCIDENTAL_FALL",
    }.issubset(codes)


def test_create_user_and_terms_acceptance(db):
    """Verifica creación de usuario Vigía, términos versionados y aceptación única."""
    user = User(
        name="Carlos Mendoza",
        email="carlos.db@example.com",
        password_hash="hash_seguro_123",
        role=UserRole.OPERATOR,
        status=UserStatus.ACTIVE,
    )
    terms = TermsAndConditions(
        version="1.0",
        title="Términos de Uso Vigía",
        content="Texto legal de prueba.",
        is_current=True,
    )
    db.add_all([user, terms])
    db.commit()
    db.refresh(user)
    db.refresh(terms)

    acc = TermsAcceptance(user_id=user.id, terms_id=terms.id, accepted=True)
    db.add(acc)
    db.commit()

    assert len(user.terms_acceptances) == 1
    assert user.terms_acceptances[0].terms.version == "1.0"


def test_infrastructure_incidents_evidence_and_notifications(db):
    """Verifica relaciones entre zones, cameras, sirens, incidents, evidence, contacts, notifications y protocols."""
    zone = Zone(name="Zona DB Test", description="Patio de pruebas")
    db.add(zone)
    db.commit()
    db.refresh(zone)

    camera = Camera(
        zone_id=zone.id,
        name="CAM-DB-01",
        source_type=VideoSourceType.RTSP,
        source="rtsp://admin:1234@192.168.1.100:554/live",
        fps=20,
        status=ConnectionStatus.ONLINE,
    )
    siren = Siren(
        zone_id=zone.id,
        name="Sirena DB Test",
        connection_type=HardwareConnectionType.SERIAL,
        port="COM3",
        status=ConnectionStatus.ONLINE,
    )
    db.add_all([camera, siren])
    db.commit()
    db.refresh(camera)

    cat = db.query(IncidentCategory).filter(IncidentCategory.code == "PHYSICAL_ASSAULT").first()
    incident = Incident(
        camera_id=camera.id,
        category_id=cat.id,
        confidence=Decimal("0.8850"),
        review_status=ReviewStatus.PENDING,
    )
    db.add(incident)
    db.commit()
    db.refresh(incident)

    ev = Evidence(
        incident_id=incident.id,
        type=EvidenceType.IMAGE,
        file_path="storage/images/vigia_db_test_01.jpg",
    )
    contact = EmergencyContact(
        name="Guardia Principal",
        type=ContactType.GUARD,
        phone="0999999999",
        email="guardia.db@example.com",
    )
    protocol = Protocol(
        category_id=cat.id,
        title="Protocolo Agresión Física",
        steps="1. Verificar cámara. 2. Enviar guardia.",
    )
    db.add_all([ev, contact, protocol])
    db.commit()
    db.refresh(contact)

    notif = Notification(
        incident_id=incident.id,
        contact_id=contact.id,
        recipient_email=contact.email,
        status=NotificationStatus.SENT,
    )
    db.add(notif)
    db.commit()

    assert incident.camera.zone.name == "Zona DB Test"
    assert len(incident.evidences) == 1
    assert len(incident.notifications) == 1
    assert len(cat.protocols) >= 1


def test_camera_fps_check_constraint(db):
    """Valida la restricción chk_cameras_fps (fps BETWEEN 15 AND 30)."""
    zone = Zone(name="Zona Check FPS")
    db.add(zone)
    db.commit()
    db.refresh(zone)

    bad_cam = Camera(
        zone_id=zone.id,
        name="CAM-BAD-FPS",
        source_type=VideoSourceType.WEBCAM,
        source="0",
        fps=5,  # Fuera de 15..30
    )
    db.add(bad_cam)
    with pytest.raises(IntegrityError):
        db.commit()
    db.rollback()
