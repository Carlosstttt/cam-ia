"""
Modelos ORM para el módulo users_and_terms (Vigía):
- users
- terms_and_conditions
- terms_acceptances
"""
from sqlalchemy import (
    Column, Integer, String, Text, Boolean, DateTime,
    ForeignKey, UniqueConstraint, text
)
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func

from app.core.database import Base
from app.models.enums import UserRole, UserStatus, pg_enum


class User(Base):
    __tablename__ = "users"

    id = Column(Integer, primary_key=True, autoincrement=True)
    name = Column(String(100), nullable=False)
    email = Column(String(150), nullable=False, unique=True)
    password_hash = Column(String(255), nullable=False)
    role = Column(
        pg_enum(UserRole, "user_role"),
        nullable=False,
        default=UserRole.OPERATOR,
        server_default=text("'operator'")
    )
    status = Column(
        pg_enum(UserStatus, "user_status"),
        nullable=False,
        default=UserStatus.ACTIVE,
        server_default=text("'active'")
    )
    created_at = Column(DateTime(timezone=True), nullable=False, server_default=func.now())
    updated_at = Column(DateTime(timezone=True), nullable=False, server_default=func.now(), onupdate=func.now())
    deleted_at = Column(DateTime(timezone=True), nullable=True)

    # Relaciones salientes/entrantes
    terms_acceptances = relationship(
        "TermsAcceptance",
        back_populates="user",
        cascade="all, delete-orphan",
        passive_deletes=True
    )
    silenced_incidents = relationship(
        "Incident",
        back_populates="silencer",
        foreign_keys="Incident.silenced_by",
        passive_deletes=True
    )
    reviewed_incidents = relationship(
        "Incident",
        back_populates="reviewer",
        foreign_keys="Incident.reviewed_by",
        passive_deletes=True
    )

    @property
    def is_active_account(self) -> bool:
        return self.status == UserStatus.ACTIVE and self.deleted_at is None

    def __repr__(self) -> str:
        return f"<User(id={self.id}, email='{self.email}', role='{self.role.value}', status='{self.status.value}')>"


class TermsAndConditions(Base):
    __tablename__ = "terms_and_conditions"

    id = Column(Integer, primary_key=True, autoincrement=True)
    version = Column(String(20), nullable=False, unique=True)
    title = Column(String(150), nullable=False)
    content = Column(Text, nullable=False)
    is_current = Column(Boolean, nullable=False, default=False, server_default=text("false"))
    published_at = Column(DateTime(timezone=True), nullable=False, server_default=func.now())
    created_at = Column(DateTime(timezone=True), nullable=False, server_default=func.now())
    updated_at = Column(DateTime(timezone=True), nullable=False, server_default=func.now(), onupdate=func.now())

    acceptances = relationship(
        "TermsAcceptance",
        back_populates="terms",
        passive_deletes=True
    )

    def __repr__(self) -> str:
        return f"<TermsAndConditions(id={self.id}, version='{self.version}', is_current={self.is_current})>"


class TermsAcceptance(Base):
    __tablename__ = "terms_acceptances"
    __table_args__ = (
        UniqueConstraint("user_id", "terms_id", name="uq_terms_acceptances_user_terms"),
    )

    id = Column(Integer, primary_key=True, autoincrement=True)
    user_id = Column(Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False)
    terms_id = Column(Integer, ForeignKey("terms_and_conditions.id", ondelete="RESTRICT"), nullable=False)
    accepted = Column(Boolean, nullable=False, default=True, server_default=text("true"))
    accepted_at = Column(DateTime(timezone=True), nullable=False, server_default=func.now())

    user = relationship("User", back_populates="terms_acceptances")
    terms = relationship("TermsAndConditions", back_populates="acceptances")

    def __repr__(self) -> str:
        return f"<TermsAcceptance(id={self.id}, user_id={self.user_id}, terms_id={self.terms_id}, accepted={self.accepted})>"
