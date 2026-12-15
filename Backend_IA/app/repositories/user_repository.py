"""
Repositorio para operaciones de base de datos sobre la entidad User (tabla `users` de Vigía).
"""
from datetime import datetime, timezone
from typing import Optional, List, Tuple
from sqlalchemy.orm import Session
from app.models.user import User
from app.models.enums import UserRole, UserStatus
from app.schemas.user import UserCreate, UserUpdate


class UserRepository:
    def __init__(self, db: Session):
        self.db = db

    def get_by_id(self, user_id: int) -> Optional[User]:
        return self.db.query(User).filter(User.id == user_id).first()

    def get_by_email(self, email: str) -> Optional[User]:
        return self.db.query(User).filter(User.email == email.lower().strip()).first()

    def get_paginated(
        self,
        skip: int = 0,
        limit: int = 20,
        role: Optional[UserRole] = None,
        status: Optional[UserStatus] = None,
    ) -> Tuple[List[User], int]:
        query = self.db.query(User)
        if role is not None:
            query = query.filter(User.role == role)
        if status is not None:
            query = query.filter(User.status == status)

        total = query.count()
        users = query.order_by(User.id.asc()).offset(skip).limit(limit).all()
        return users, total

    def create(self, user_in: UserCreate, password_hash: str) -> User:
        user = User(
            name=user_in.name.strip(),
            email=user_in.email.lower().strip(),
            password_hash=password_hash,
            role=user_in.role,
            status=user_in.status,
        )
        self.db.add(user)
        self.db.commit()
        self.db.refresh(user)
        return user

    def update(self, user: User, user_in: UserUpdate, new_password_hash: Optional[str] = None) -> User:
        if user_in.name is not None:
            user.name = user_in.name.strip()
        if user_in.email is not None:
            user.email = user_in.email.lower().strip()
        if user_in.role is not None:
            user.role = user_in.role
        if user_in.status is not None:
            user.status = user_in.status
            if user_in.status == UserStatus.ACTIVE:
                user.deleted_at = None
            elif user.deleted_at is None:
                user.deleted_at = datetime.now(timezone.utc)
        if new_password_hash is not None:
            user.password_hash = new_password_hash

        self.db.commit()
        self.db.refresh(user)
        return user

    def soft_delete(self, user: User) -> User:
        """Eliminación lógica de usuario: status='inactive' y deleted_at=now()."""
        user.status = UserStatus.INACTIVE
        user.deleted_at = datetime.now(timezone.utc)
        self.db.commit()
        self.db.refresh(user)
        return user
