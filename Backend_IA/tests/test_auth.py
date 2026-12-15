"""
Pruebas automatizadas de Autenticación y Seguridad (Vigía).
"""
from datetime import timedelta
import pytest
from app.core.security import get_password_hash, create_access_token
from app.models.user import User
from app.models.enums import UserRole, UserStatus


@pytest.fixture(autouse=True)
def seed_auth_users(db):
    """Siembra usuarios de prueba para autenticación."""
    if not db.query(User).filter(User.email == "admin.auth@example.com").first():
        admin = User(
            name="Admin Test",
            email="admin.auth@example.com",
            password_hash=get_password_hash("Password123*"),
            role=UserRole.ADMIN,
            status=UserStatus.ACTIVE,
        )
        inactive_user = User(
            name="Inactivo User",
            email="inactivo.auth@example.com",
            password_hash=get_password_hash("Password123*"),
            role=UserRole.OPERATOR,
            status=UserStatus.INACTIVE,
        )
        operator_user = User(
            name="Operador Seguridad",
            email="operator.auth@example.com",
            password_hash=get_password_hash("Operador123*"),
            role=UserRole.OPERATOR,
            status=UserStatus.ACTIVE,
        )
        db.add_all([admin, inactive_user, operator_user])
        db.commit()


def test_login_successful_with_email(client):
    """Valida login exitoso con email y contraseña correctos."""
    response = client.post(
        "/api/auth/login",
        json={"email": "admin.auth@example.com", "password": "Password123*"},
    )
    assert response.status_code == 200
    data = response.json()
    assert "access_token" in data
    assert "refresh_token" in data
    assert data["token_type"] == "bearer"
    assert data["user"]["email"] == "admin.auth@example.com"
    assert data["user"]["role"] == "admin"


def test_login_with_oauth2_username_alias(client):
    """Valida compatibilidad con campo 'username' (OAuth2/Swagger)."""
    response = client.post(
        "/api/auth/login",
        json={"username": "admin.auth@example.com", "password": "Password123*"},
    )
    assert response.status_code == 200
    assert response.json()["user"]["email"] == "admin.auth@example.com"


def test_login_incorrect_password(client):
    response = client.post(
        "/api/auth/login",
        json={"email": "admin.auth@example.com", "password": "ClaveEquivocada123"},
    )
    assert response.status_code == 401
    assert "incorrectas" in response.json()["detail"].lower()


def test_login_user_not_found(client):
    response = client.post(
        "/api/auth/login",
        json={"email": "fantasma@example.com", "password": "Password123*"},
    )
    assert response.status_code == 401


def test_login_inactive_user(client):
    response = client.post(
        "/api/auth/login",
        json={"email": "inactivo.auth@example.com", "password": "Password123*"},
    )
    assert response.status_code == 403
    assert "desactivada" in response.json()["detail"].lower()


def test_get_me_endpoint_with_valid_token(client):
    login_res = client.post(
        "/api/auth/login",
        json={"email": "admin.auth@example.com", "password": "Password123*"},
    )
    token = login_res.json()["access_token"]

    response = client.get(
        "/api/auth/me",
        headers={"Authorization": f"Bearer {token}"},
    )
    assert response.status_code == 200
    assert response.json()["email"] == "admin.auth@example.com"


def test_invalid_token(client):
    response = client.get(
        "/api/auth/me",
        headers={"Authorization": "Bearer token_falso_invalido_12345"},
    )
    assert response.status_code == 401


def test_expired_token(client):
    expired_token = create_access_token(
        subject="admin.auth@example.com",
        user_id=1,
        rol="admin",
        expires_delta=timedelta(seconds=-10),
    )
    response = client.get(
        "/api/auth/me",
        headers={"Authorization": f"Bearer {expired_token}"},
    )
    assert response.status_code == 401
    assert "expirado" in response.json()["detail"].lower()


def test_refresh_token_flow(client):
    login_res = client.post(
        "/api/auth/login",
        json={"email": "operator.auth@example.com", "password": "Operador123*"},
    )
    refresh_token = login_res.json()["refresh_token"]

    refresh_res = client.post(
        "/api/auth/refresh",
        json={"refresh_token": refresh_token},
    )
    assert refresh_res.status_code == 200
    data = refresh_res.json()
    assert "access_token" in data
    assert data["refresh_token"] != refresh_token


def test_logout_revokes_token(client):
    login_res = client.post(
        "/api/auth/login",
        json={"email": "operator.auth@example.com", "password": "Operador123*"},
    )
    access_token = login_res.json()["access_token"]

    logout_res = client.post(
        "/api/auth/logout",
        headers={"Authorization": f"Bearer {access_token}"},
    )
    assert logout_res.status_code == 200
    assert logout_res.json()["revoked"] is True

    retry_res = client.get(
        "/api/auth/me",
        headers={"Authorization": f"Bearer {access_token}"},
    )
    assert retry_res.status_code == 401
    assert "revocado" in retry_res.json()["detail"].lower()


def test_change_password(client):
    login_res = client.post(
        "/api/auth/login",
        json={"email": "admin.auth@example.com", "password": "Password123*"},
    )
    token = login_res.json()["access_token"]

    change_res = client.post(
        "/api/auth/change-password",
        headers={"Authorization": f"Bearer {token}"},
        json={
            "current_password": "Password123*",
            "new_password": "NewSecretPassword2026*",
        },
    )
    assert change_res.status_code == 200

    old_login = client.post(
        "/api/auth/login",
        json={"email": "admin.auth@example.com", "password": "Password123*"},
    )
    assert old_login.status_code == 401

    new_login = client.post(
        "/api/auth/login",
        json={"email": "admin.auth@example.com", "password": "NewSecretPassword2026*"},
    )
    assert new_login.status_code == 200
