"""
Pruebas automatizadas de Categorías, Protocolos Operativos, Términos y Condiciones,
Métricas de Evaluación IA (RNF-08) y Resumen Estadístico.
"""
import pytest
from app.models.user import User
from app.models.enums import UserRole, UserStatus
from app.core.security import get_password_hash


@pytest.fixture(autouse=True)
def seed_cpt_users(db):
    if not db.query(User).filter(User.email == "admin.cpt@example.com").first():
        db.add_all([
            User(
                name="Admin CPT",
                email="admin.cpt@example.com",
                password_hash=get_password_hash("CptPass123*"),
                role=UserRole.ADMIN,
                status=UserStatus.ACTIVE,
            ),
            User(
                name="Operador CPT",
                email="op.cpt@example.com",
                password_hash=get_password_hash("CptPass123*"),
                role=UserRole.OPERATOR,
                status=UserStatus.ACTIVE,
            ),
        ])
        db.commit()


def _token(client, email: str) -> str:
    res = client.post("/api/auth/login", json={"email": email, "password": "CptPass123*"})
    assert res.status_code == 200
    return res.json()["access_token"]


def test_categories_update_and_protocols_crud(client):
    admin_token = _token(client, "admin.cpt@example.com")
    op_token = _token(client, "op.cpt@example.com")

    cats = client.get("/api/categories", headers={"Authorization": f"Bearer {op_token}"}).json()
    cat_id = cats[0]["id"]

    # Admin ajusta umbral de categoría
    upd = client.put(
        f"/api/categories/{cat_id}",
        headers={"Authorization": f"Bearer {admin_token}"},
        json={"confidence_threshold": "0.80", "persistence_ms": 1200},
    )
    assert upd.status_code == 200
    assert float(upd.json()["confidence_threshold"]) == 0.80

    # Crear protocolo
    prot_res = client.post(
        "/api/protocols",
        headers={"Authorization": f"Bearer {admin_token}"},
        json={
            "category_id": cat_id,
            "title": "Protocolo de Emergencia Estándar",
            "steps": "1. Verificar video. 2. Activar sirena. 3. Notificar guardia.",
        },
    )
    assert prot_res.status_code == 201
    pid = prot_res.json()["id"]

    # Listar protocolos
    list_res = client.get(f"/api/protocols?category_id={cat_id}", headers={"Authorization": f"Bearer {op_token}"})
    assert list_res.status_code == 200
    assert list_res.json()["total"] >= 1

    # Eliminar lógicamente protocolo
    del_res = client.delete(f"/api/protocols/{pid}", headers={"Authorization": f"Bearer {admin_token}"})
    assert del_res.status_code == 200
    assert del_res.json()["is_active"] is False


def test_terms_and_conditions_versioning_and_acceptance(client):
    admin_token = _token(client, "admin.cpt@example.com")
    op_token = _token(client, "op.cpt@example.com")

    # Publicar versión 1.0
    t_res = client.post(
        "/api/terms",
        headers={"Authorization": f"Bearer {admin_token}"},
        json={
            "version": "1.0-test",
            "title": "Términos de Uso Vigía 1.0",
            "content": "El usuario acepta las políticas de privacidad y videovigilancia.",
            "is_current": True,
        },
    )
    assert t_res.status_code == 201
    terms_id = t_res.json()["id"]

    # Verificar versión actual
    cur_res = client.get("/api/terms/current")
    assert cur_res.status_code == 200
    assert cur_res.json()["version"] == "1.0-test"

    # Operador aún no acepta
    st_before = client.get("/api/terms/my-status", headers={"Authorization": f"Bearer {op_token}"})
    assert st_before.status_code == 200
    assert st_before.json()["accepted"] is False

    # Operador acepta términos
    acc_res = client.post(
        f"/api/terms/{terms_id}/accept",
        headers={"Authorization": f"Bearer {op_token}"},
        json={"accepted": True},
    )
    assert acc_res.status_code == 200
    assert acc_res.json()["accepted"] is True

    st_after = client.get("/api/terms/my-status", headers={"Authorization": f"Bearer {op_token}"})
    assert st_after.status_code == 200
    assert st_after.json()["accepted"] is True


def test_ai_evaluation_metrics_and_stats_overview(client):
    admin_token = _token(client, "admin.cpt@example.com")

    # Evaluación de métricas RNF-08
    eval_res = client.post(
        "/api/ai/evaluate",
        headers={"Authorization": f"Bearer {admin_token}"},
        json=[
            {"ground_truth": True, "predicted": True},
            {"ground_truth": True, "predicted": True},
            {"ground_truth": False, "predicted": True},
            {"ground_truth": True, "predicted": False},
        ],
    )
    assert eval_res.status_code == 200
    m = eval_res.json()
    assert m["true_positives"] == 2
    assert m["false_positives"] == 1
    assert m["false_negatives"] == 1
    assert m["precision"] == round(2 / 3, 4)
    assert m["recall"] == round(2 / 3, 4)

    # Métricas operativas y overview
    op_metrics = client.get("/api/ai/metrics", headers={"Authorization": f"Bearer {admin_token}"})
    assert op_metrics.status_code == 200
    overview = client.get("/api/stats/overview", headers={"Authorization": f"Bearer {admin_token}"})
    assert overview.status_code == 200
    assert "avg_silence_response_seconds" in overview.json()
