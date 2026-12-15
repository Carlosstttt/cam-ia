"""
Pruebas automatizadas de Contactos de Emergencia, Notificaciones SMTP y Sirenas Arduino.
"""
import pytest
from app.models.user import User
from app.models.zone import Zone
from app.models.enums import UserRole, UserStatus
from app.core.security import get_password_hash


@pytest.fixture(autouse=True)
def seed_contacts_sirens_users(db):
    if not db.query(User).filter(User.email == "admin.cs@example.com").first():
        db.add_all([
            User(
                name="Admin CS",
                email="admin.cs@example.com",
                password_hash=get_password_hash("CsPass123*"),
                role=UserRole.ADMIN,
                status=UserStatus.ACTIVE,
            ),
            User(
                name="Operador CS",
                email="op.cs@example.com",
                password_hash=get_password_hash("CsPass123*"),
                role=UserRole.OPERATOR,
                status=UserStatus.ACTIVE,
            ),
        ])
        db.commit()
    if not db.query(Zone).filter(Zone.name == "Zona Sirenas Test").first():
        db.add(Zone(name="Zona Sirenas Test"))
        db.commit()


def _token(client, email: str) -> str:
    res = client.post("/api/auth/login", json={"email": email, "password": "CsPass123*"})
    assert res.status_code == 200
    return res.json()["access_token"]


def test_emergency_contacts_crud_and_notifications_log(client, db):
    admin_token = _token(client, "admin.cs@example.com")
    op_token = _token(client, "op.cs@example.com")

    # Operador no puede crear contacto
    forbidden = client.post(
        "/api/contacts",
        headers={"Authorization": f"Bearer {op_token}"},
        json={"name": "No autorizado", "type": "guard"},
    )
    assert forbidden.status_code == 403

    # Admin crea contacto
    create_res = client.post(
        "/api/contacts",
        headers={"Authorization": f"Bearer {admin_token}"},
        json={
            "name": "Brigada Médica Campus",
            "type": "medical_brigade",
            "phone": "0991112223",
            "email": "brigada@example.com",
            "receives_email": True,
        },
    )
    assert create_res.status_code == 201
    cid = create_res.json()["id"]

    # Actualizar y listar
    upd_res = client.put(
        f"/api/contacts/{cid}",
        headers={"Authorization": f"Bearer {admin_token}"},
        json={"phone": "0990001112"},
    )
    assert upd_res.status_code == 200
    assert upd_res.json()["phone"] == "0990001112"

    # Consultar bitácora de notificaciones
    notif_res = client.get("/api/notifications", headers={"Authorization": f"Bearer {op_token}"})
    assert notif_res.status_code == 200
    assert "items" in notif_res.json()

    # Soft delete
    del_res = client.delete(f"/api/contacts/{cid}", headers={"Authorization": f"Bearer {admin_token}"})
    assert del_res.status_code == 200
    assert del_res.json()["is_active"] is False


def test_sirens_crud_and_logical_activation(client, db):
    admin_token = _token(client, "admin.cs@example.com")
    op_token = _token(client, "op.cs@example.com")
    zone = db.query(Zone).filter(Zone.name == "Zona Sirenas Test").first()

    # Admin registra sirena Arduino sin puerto físico (para probar adaptador lógico)
    siren_res = client.post(
        "/api/sirens",
        headers={"Authorization": f"Bearer {admin_token}"},
        json={
            "zone_id": zone.id,
            "name": "Sirena Arduino Prueba",
            "connection_type": "serial",
            "port": None,
        },
    )
    assert siren_res.status_code == 201
    sid = siren_res.json()["id"]

    # Operador activa y desactiva la sirena
    act_res = client.post(f"/api/sirens/{sid}/activate", headers={"Authorization": f"Bearer {op_token}"})
    assert act_res.status_code == 200
    assert act_res.json()["action"] == "activate"
    assert act_res.json()["status"] == "online"

    deact_res = client.post(f"/api/sirens/{sid}/deactivate", headers={"Authorization": f"Bearer {op_token}"})
    assert deact_res.status_code == 200
    assert deact_res.json()["action"] == "deactivate"

    # Admin desactiva lógicamente
    del_res = client.delete(f"/api/sirens/{sid}", headers={"Authorization": f"Bearer {admin_token}"})
    assert del_res.status_code == 200
    assert del_res.json()["is_active"] is False
