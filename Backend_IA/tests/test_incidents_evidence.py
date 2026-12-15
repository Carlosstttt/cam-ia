"""
Pruebas automatizadas de Incidentes, Evidencias, Silenciado, Revisión y Retención (Vigía).
"""
import os
import pytest
import numpy as np
from app.models.user import User
from app.models.zone import Zone
from app.models.camera import Camera
from app.models.incident_category import IncidentCategory
from app.models.enums import UserRole, UserStatus, VideoSourceType, ReviewStatus
from app.core.security import get_password_hash
from app.services.incident_service import IncidentService
from app.schemas.ai import FrameAnalysisResult, IncidentSignal


@pytest.fixture(autouse=True)
def seed_incidents_fixtures(db):
    if not db.query(User).filter(User.email == "admin.inc@example.com").first():
        db.add_all([
            User(
                name="Admin Incidentes",
                email="admin.inc@example.com",
                password_hash=get_password_hash("IncPass123*"),
                role=UserRole.ADMIN,
                status=UserStatus.ACTIVE,
            ),
            User(
                name="Operador Incidentes",
                email="op.inc@example.com",
                password_hash=get_password_hash("IncPass123*"),
                role=UserRole.OPERATOR,
                status=UserStatus.ACTIVE,
            ),
            User(
                name="Auditor Incidentes",
                email="aud.inc@example.com",
                password_hash=get_password_hash("IncPass123*"),
                role=UserRole.AUDITOR,
                status=UserStatus.ACTIVE,
            ),
        ])
        db.commit()

    if not db.query(Zone).filter(Zone.name == "Zona Incidentes Test").first():
        z = Zone(name="Zona Incidentes Test")
        db.add(z)
        db.commit()
        db.refresh(z)
        db.add(Camera(
            zone_id=z.id,
            name="CAM-INC-01",
            source_type=VideoSourceType.WEBCAM,
            source="0",
            fps=15,
        ))
        db.commit()


def _login(client, email: str) -> str:
    res = client.post("/api/auth/login", json={"email": email, "password": "IncPass123*"})
    assert res.status_code == 200
    return res.json()["access_token"]


def test_simulate_incident_silence_review_and_download_evidence(client, db):
    op_token = _login(client, "op.inc@example.com")
    aud_token = _login(client, "aud.inc@example.com")
    admin_token = _login(client, "admin.inc@example.com")

    cam = db.query(Camera).filter(Camera.name == "CAM-INC-01").first()

    # 1. Simular incidente (system_test) con captura de evidencia
    sim_res = client.post(
        "/api/incidents/simulate",
        headers={"Authorization": f"Bearer {op_token}"},
        json={
            "camera_id": cam.id,
            "category_code": "PHYSICAL_ASSAULT",
            "confidence": 0.92,
            "capture_snapshot": True,
        },
    )
    assert sim_res.status_code == 201
    inc = sim_res.json()
    assert inc["review_status"] == "system_test"
    assert inc["alarm_active"] is True
    assert len(inc["evidences"]) == 1

    inc_id = inc["id"]
    ev_id = inc["evidences"][0]["id"]
    ev_path = inc["evidences"][0]["file_path"]
    assert os.path.exists(ev_path)

    # 2. Auditor puede consultar historial y descargar evidencia, pero NO silenciar ni revisar
    hist_res = client.get("/api/incidents", headers={"Authorization": f"Bearer {aud_token}"})
    assert hist_res.status_code == 200
    assert hist_res.json()["total"] >= 1

    dl_res = client.get(f"/api/evidence/{ev_id}/download", headers={"Authorization": f"Bearer {aud_token}"})
    assert dl_res.status_code == 200
    assert len(dl_res.content) > 0

    aud_silence = client.patch(f"/api/incidents/{inc_id}/silence", headers={"Authorization": f"Bearer {aud_token}"})
    assert aud_silence.status_code == 403

    # 3. Operador silencia alarma
    sil_res = client.patch(f"/api/incidents/{inc_id}/silence", headers={"Authorization": f"Bearer {op_token}"})
    assert sil_res.status_code == 200
    assert sil_res.json()["alarm_active"] is False
    assert sil_res.json()["silenced_by"] is not None

    # 4. Operador revisa incidente
    rev_res = client.patch(
        f"/api/incidents/{inc_id}/review",
        headers={"Authorization": f"Bearer {op_token}"},
        json={"review_status": "confirmed"},
    )
    assert rev_res.status_code == 200
    assert rev_res.json()["review_status"] == "confirmed"
    assert rev_res.json()["reviewed_by"] is not None

    # 5. Limpiar evidencia generada en la prueba (retention_days=0 solo si es necesario, o borrar archivo temporal de prueba)
    if os.path.exists(ev_path):
        # Probar endpoint cleanup (retention_days=30 no borra lo recien creado)
        clean_res = client.post("/api/evidence/cleanup?retention_days=30", headers={"Authorization": f"Bearer {admin_token}"})
        assert clean_res.status_code == 200
        assert clean_res.json()["deleted_records"] == 0


def test_ai_pipeline_signal_creates_incident_with_cooldown(db):
    """Prueba la conexión automática IA -> PostgreSQL respetando umbral y cooldown."""
    cam = db.query(Camera).filter(Camera.name == "CAM-INC-01").first()
    cat = db.query(IncidentCategory).filter(IncidentCategory.code == "ACCIDENTAL_FALL").first()
    # Ajustar persistence_ms temporalmente a 0 para test unitario determinista
    old_persistence = cat.persistence_ms
    cat.persistence_ms = 0
    db.commit()

    try:
        frame = np.zeros((240, 320, 3), dtype=np.uint8)
        analysis = FrameAnalysisResult(
            timestamp="2026-12-08T00:00:00Z",
            camera_id=cam.id,
            num_personas=1,
            personas=[],
            senales_riesgo=[
                IncidentSignal(tipo="Caída", detectado=True, confianza=0.89, detalles="Test caída")
            ],
            latencia_ms=12.0,
        )

        # Primera llamada debe crear el incidente
        created_1 = IncidentService.process_ai_signals_for_camera(db.get_bind(), cam.id, frame, analysis)
        assert len(created_1) == 1

        # Segunda llamada inmediata debe ser bloqueada por cooldown
        created_2 = IncidentService.process_ai_signals_for_camera(db.get_bind(), cam.id, frame, analysis)
        assert len(created_2) == 0
    finally:
        cat.persistence_ms = old_persistence
        db.commit()
