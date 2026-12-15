"""
Módulo de Seguridad Criptográfica, Hashing de Contraseñas y Gestión de JWT.
Incluye persistencia en disco de tokens revocados para sobrevivir reinicios del servidor.
"""
from datetime import datetime, timedelta, timezone
from typing import Optional, Dict, Any, Set
import json
import os
import threading
import uuid
import bcrypt
import jwt
from app.core.config import settings

_REVOKED_TOKENS_FILE = os.path.join("logs", "revoked_tokens.json")
_revoked_lock = threading.Lock()


def _load_revoked_tokens() -> Set[str]:
    if not os.path.exists(_REVOKED_TOKENS_FILE):
        return set()
    try:
        with open(_REVOKED_TOKENS_FILE, "r", encoding="utf-8") as f:
            data = json.load(f)
            if isinstance(data, list):
                return set(data)
    except Exception:
        pass
    return set()


def _save_revoked_tokens(tokens: Set[str]) -> None:
    try:
        os.makedirs(os.path.dirname(_REVOKED_TOKENS_FILE), exist_ok=True)
        with open(_REVOKED_TOKENS_FILE, "w", encoding="utf-8") as f:
            json.dump(list(tokens), f)
    except Exception:
        pass


_revoked_tokens: Set[str] = _load_revoked_tokens()


def verify_password(plain_password: str, hashed_password: str) -> bool:
    """Verifica si la contraseña en texto plano coincide con el hash almacenado."""
    try:
        pwd_bytes = plain_password.encode("utf-8")[:72]
        hash_bytes = hashed_password.encode("utf-8")
        return bcrypt.checkpw(pwd_bytes, hash_bytes)
    except Exception:
        return False


def get_password_hash(password: str) -> str:
    """Genera el hash seguro bcrypt a partir de una contraseña en texto plano."""
    pwd_bytes = password.encode("utf-8")[:72]
    salt = bcrypt.gensalt(rounds=12)
    return bcrypt.hashpw(pwd_bytes, salt).decode("utf-8")


def create_access_token(subject: str, user_id: int, rol: str, expires_delta: Optional[timedelta] = None) -> str:
    """Crea un token JWT de acceso de corta duración."""
    if expires_delta:
        expire = datetime.now(timezone.utc) + expires_delta
    else:
        expire = datetime.now(timezone.utc) + timedelta(minutes=settings.ACCESS_TOKEN_EXPIRE_MINUTES)

    to_encode: Dict[str, Any] = {
        "sub": subject,
        "user_id": user_id,
        "rol": rol,
        "type": "access",
        "jti": str(uuid.uuid4()),
        "exp": expire,
        "iat": datetime.now(timezone.utc),
    }
    return jwt.encode(to_encode, settings.SECRET_KEY, algorithm=settings.ALGORITHM)


def create_refresh_token(subject: str, user_id: int, rol: str, expires_delta: Optional[timedelta] = None) -> str:
    """Crea un token JWT de refresco con identificador único 'jti'."""
    if expires_delta:
        expire = datetime.now(timezone.utc) + expires_delta
    else:
        expire = datetime.now(timezone.utc) + timedelta(days=settings.REFRESH_TOKEN_EXPIRE_DAYS)

    to_encode: Dict[str, Any] = {
        "sub": subject,
        "user_id": user_id,
        "rol": rol,
        "type": "refresh",
        "jti": str(uuid.uuid4()),
        "exp": expire,
        "iat": datetime.now(timezone.utc),
    }
    return jwt.encode(to_encode, settings.SECRET_KEY, algorithm=settings.ALGORITHM)


def decode_token(token: str) -> Dict[str, Any]:
    """Decodifica y valida la firma y expiración de un token JWT."""
    return jwt.decode(
        token,
        settings.SECRET_KEY,
        algorithms=[settings.ALGORITHM],
    )


def revoke_token(token: str) -> bool:
    """Registra el identificador jti o el token en la lista persistente de revocación."""
    key = token
    try:
        payload = decode_token(token)
        key = payload.get("jti") or token
    except jwt.PyJWTError:
        try:
            unverified = jwt.decode(token, options={"verify_signature": False})
            key = unverified.get("jti") or token
        except Exception:
            key = token

    with _revoked_lock:
        _revoked_tokens.add(key)
        _save_revoked_tokens(_revoked_tokens)
    return True


def is_token_revoked(token: str) -> bool:
    """Verifica si el token o su identificador 'jti' ha sido revocado."""
    with _revoked_lock:
        if token in _revoked_tokens:
            return True
        try:
            unverified_payload = jwt.decode(token, options={"verify_signature": False})
            jti = unverified_payload.get("jti")
            if jti and jti in _revoked_tokens:
                return True
        except Exception:
            pass
    return False
