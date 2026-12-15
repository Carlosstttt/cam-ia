"""
Esquemas Pydantic para el módulo de Autenticación y Tokens JWT en Vigía.
"""
from typing import Optional
from pydantic import BaseModel, Field, model_validator
from app.schemas.user import UserResponse


class LoginRequest(BaseModel):
    """Permite autenticarse mediante correo electrónico (acepta clave 'email' o 'username' para compatibilidad)."""
    email: Optional[str] = Field(None, description="Correo electrónico del usuario", examples=["admin@example.com"])
    username: Optional[str] = Field(None, description="Alias compatible con formularios OAuth2 (correo electrónico)")
    password: str = Field(..., description="Contraseña en texto plano")

    @model_validator(mode="after")
    def validate_identifier(self):
        if not self.email and not self.username:
            raise ValueError("Debe proporcionar el correo electrónico ('email' o 'username').")
        return self

    @property
    def identifier(self) -> str:
        return (self.email or self.username or "").strip().lower()


class TokenResponse(BaseModel):
    access_token: str
    refresh_token: str
    token_type: str = "bearer"
    expires_in: int = Field(..., description="Tiempo de expiración en segundos")
    user: UserResponse


class RefreshTokenRequest(BaseModel):
    refresh_token: str = Field(..., description="Token de refresco válido para emitir un nuevo access_token")


class ChangePasswordRequest(BaseModel):
    current_password: str = Field(..., min_length=6, description="Contraseña actual")
    new_password: str = Field(..., min_length=6, max_length=100, description="Nueva contraseña segura")


class LogoutResponse(BaseModel):
    message: str = "Sesión cerrada exitosamente"
    revoked: bool = True
