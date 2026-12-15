"""
Pruebas automatizadas de Zonas, Categorías Iniciales y Vistas Estadísticas de Vigía (RF-15, RF-23).
Verifica que las vistas excluyan los incidentes marcados como `system_test`.
"""
from decimal import Decimal
import pytest
from app.core.security import get_password_hash
from app.models import (
    User, Zone, Camera, IncidentCategory, Incident,
    UserRole, UserStatus, VideoSourceType, ReviewStatus,
)


@pytest.fixture(autouse=True)
def seed_stats_data(db):
    if not db.query(User).filter(User.email == "auditor.stats@example.com").first():
        db.add(
            User(
                name="Auditor Stats",
                email="auditor.stats@example.com",
                password_hash=get_password_hash("StatsPass123*"),
                role=UserRole.AUDITOR,
                status=UserStatus.ACTIVE,
            )
        )
        db.commit()


def test_list_categories_and_statistical_views_exclude_system_test(client, db):
    login_res = client.post("/api/auth/login", json={"email": "auditor.stats@example.com", "password": "StatsPass123*"})
    token = login_res.json()["access_token"]
    headers = {"Authorization": f"Bearer {token}"}

    before_hour = sum(r["total_incidents"] for r in client.get("/api/stats/by-hour", headers=headers).json())
    before_pa = next(
        r["total_incidents"]
        for r in client.get("/api/stats/by-category", headers=headers).json()
        if r["category_code"] == "PHYSICAL_ASSAULT"
    )

    before_fa = client.get("/api/stats/false-alarms", headers=headers).json()
    before_conf = before_fa["confirmed_count"]
    before_fp = before_fa["false_positive_count"]

    # Crear zona, cámara e incidentes (1 confirmed, 1 false_positive, 1 system_test)
    zone = Zone(name="Zona Stats View")
    db.add(zone)
    db.commit()
    db.refresh(zone)

    cam = Camera(
        zone_id=zone.id,
        name="CAM-STATS-01",
        source_type=VideoSourceType.WEBCAM,
        source="0",
        fps=15,
    )
    db.add(cam)
    db.commit()
    db.refresh(cam)

    cat = db.query(IncidentCategory).filter(IncidentCategory.code == "PHYSICAL_ASSAULT").first()
    db.add_all([
        Incident(camera_id=cam.id, category_id=cat.id, confidence=Decimal("0.9100"), review_status=ReviewStatus.CONFIRMED),
        Incident(camera_id=cam.id, category_id=cat.id, confidence=Decimal("0.7600"), review_status=ReviewStatus.FALSE_POSITIVE),
        Incident(camera_id=cam.id, category_id=cat.id, confidence=Decimal("0.9900"), review_status=ReviewStatus.SYSTEM_TEST),
    ])
    db.commit()

    # 1. Categorías (5 iniciales)
    cat_res = client.get("/api/categories", headers=headers)
    assert cat_res.status_code == 200
    assert len(cat_res.json()) == 5

    # 2. Vista por hora (excluye system_test -> incrementa en +2, no +3)
    hour_res = client.get("/api/stats/by-hour", headers=headers)
    assert hour_res.status_code == 200
    after_hour = sum(r["total_incidents"] for r in hour_res.json())
    assert after_hour == before_hour + 2

    # 3. Vista por categoría (PHYSICAL_ASSAULT incrementa en +2, excluyendo system_test)
    cat_stats_res = client.get("/api/stats/by-category", headers=headers)
    assert cat_stats_res.status_code == 200
    after_pa = next(r["total_incidents"] for r in cat_stats_res.json() if r["category_code"] == "PHYSICAL_ASSAULT")
    assert after_pa == before_pa + 2

    # 4. Vista de porcentaje de falsas alarmas (excluye system_test; +1 confirmed y +1 false_positive)
    fa_res = client.get("/api/stats/false-alarms", headers=headers)
    assert fa_res.status_code == 200
    fa_data = fa_res.json()
    assert fa_data["confirmed_count"] == before_conf + 1
    assert fa_data["false_positive_count"] == before_fp + 1
    assert fa_data["total_evaluated"] == (before_conf + before_fp + 2)
