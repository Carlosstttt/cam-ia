"""
Pruebas automatizadas de Administración de Usuarios y Roles RBAC en Vigía (admin, operator, auditor).
"""
import pytest
from app.core.security import get_password_hash
from app.models.user import User
from app.models.enums import UserRole, UserStatus


@pytest.fixture(autouse=True)
def seed_users_data(db):
    if not db.query(User).filter(User.email == "superadmin@example.com").first():
        admin = User(
            name="Super Admin",
            email="superadmin@example.com",
            password_hash=get_password_hash("AdminPass123*"),
            role=UserRole.ADMIN,
            status=UserStatus.ACTIVE,
        )
        auditor = User(
            name="Laura Auditor",
            email="laura@example.com",
            password_hash=get_password_hash("AudPass123*"),
            role=UserRole.AUDITOR,
            status=UserStatus.ACTIVE,
        )
        operator = User(
            name="Pedro Operador",
            email="pedro@example.com",
            password_hash=get_password_hash("OpPass123*"),
            role=UserRole.OPERATOR,
            status=UserStatus.ACTIVE,
        )
        db.add_all([admin, auditor, operator])
        db.commit()


def get_token_for(client, email: str, password: str) -> str:
    res = client.post("/api/auth/login", json={"email": email, "password": password})
    assert res.status_code == 200
    return res.json()["access_token"]


def test_list_users_as_admin(client):
    token = get_token_for(client, "superadmin@example.com", "AdminPass123*")
    res = client.get("/api/users", headers={"Authorization": f"Bearer {token}"})
    assert res.status_code == 200
    data = res.json()
    assert "items" in data
    assert data["total"] >= 3


def test_list_users_as_auditor(client):
    token = get_token_for(client, "laura@example.com", "AudPass123*")
    res = client.get("/api/users", headers={"Authorization": f"Bearer {token}"})
    assert res.status_code == 200


def test_list_users_as_operator_forbidden(client):
    token = get_token_for(client, "pedro@example.com", "OpPass123*")
    res = client.get("/api/users", headers={"Authorization": f"Bearer {token}"})
    assert res.status_code == 403
    assert "permisos insuficientes" in res.json()["detail"].lower()


def test_create_user_as_admin(client):
    token = get_token_for(client, "superadmin@example.com", "AdminPass123*")
    res = client.post(
        "/api/users",
        headers={"Authorization": f"Bearer {token}"},
        json={
            "name": "Ana Gómez",
            "email": "ana.gomez@example.com",
            "password": "PasswordSeguro2026*",
            "role": "operator",
            "status": "active",
        },
    )
    assert res.status_code == 201
    created = res.json()
    assert created["email"] == "ana.gomez@example.com"
    assert created["role"] == "operator"


def test_create_user_duplicate_email_fails(client):
    token = get_token_for(client, "superadmin@example.com", "AdminPass123*")
    res = client.post(
        "/api/users",
        headers={"Authorization": f"Bearer {token}"},
        json={
            "name": "Duplicado Test",
            "email": "ana.gomez@example.com",
            "password": "PasswordSeguro2026*",
            "role": "operator",
        },
    )
    assert res.status_code == 400
    assert "ya se encuentra registrado" in res.json()["detail"].lower()


def test_create_user_as_auditor_forbidden(client):
    token = get_token_for(client, "laura@example.com", "AudPass123*")
    res = client.post(
        "/api/users",
        headers={"Authorization": f"Bearer {token}"},
        json={
            "name": "Test User",
            "email": "testuser@example.com",
            "password": "PasswordSeguro2026*",
            "role": "operator",
        },
    )
    assert res.status_code == 403


def test_update_user_as_admin(client):
    token = get_token_for(client, "superadmin@example.com", "AdminPass123*")
    list_res = client.get("/api/users?role=operator&size=100", headers={"Authorization": f"Bearer {token}"})
    ana = next(u for u in list_res.json()["items"] if u["email"] == "ana.gomez@example.com")

    update_res = client.put(
        f"/api/users/{ana['id']}",
        headers={"Authorization": f"Bearer {token}"},
        json={"name": "Ana María Gómez Silva"},
    )
    assert update_res.status_code == 200
    assert update_res.json()["name"] == "Ana María Gómez Silva"


def test_delete_user_soft_delete(client):
    token = get_token_for(client, "superadmin@example.com", "AdminPass123*")
    list_res = client.get("/api/users?size=100", headers={"Authorization": f"Bearer {token}"})
    ana = next(u for u in list_res.json()["items"] if u["email"] == "ana.gomez@example.com")

    del_res = client.delete(f"/api/users/{ana['id']}", headers={"Authorization": f"Bearer {token}"})
    assert del_res.status_code == 200
    assert del_res.json()["status"] == "inactive"
    assert del_res.json()["deleted_at"] is not None

    login_try = client.post("/api/auth/login", json={"email": "ana.gomez@example.com", "password": "PasswordSeguro2026*"})
    assert login_try.status_code == 403


def test_admin_cannot_delete_himself(client):
    token = get_token_for(client, "superadmin@example.com", "AdminPass123*")
    me_res = client.get("/api/auth/me", headers={"Authorization": f"Bearer {token}"})
    my_id = me_res.json()["id"]

    del_try = client.delete(f"/api/users/{my_id}", headers={"Authorization": f"Bearer {token}"})
    assert del_try.status_code == 400
    assert "no puede desactivar su propia cuenta" in del_try.json()["detail"].lower()
