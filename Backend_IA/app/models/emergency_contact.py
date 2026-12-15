"""
Modelo ORM para la tabla emergency_contacts del módulo alerts_and_protocols (Vigía).
Agenda de contactos de emergencia (RF-10, RF-14).
"""
from sqlalchemy import Column, Integer, String, Boolean, DateTime, text
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func

from app.core.database import Base
from app.models.enums import ContactType, pg_enum


class EmergencyContact(Base):
    __tablename__ = "emergency_contacts"

    id = Column(Integer, primary_key=True, autoincrement=True)
    name = Column(String(150), nullable=False)
    type = Column(pg_enum(ContactType, "contact_type"), nullable=False)
    phone = Column(String(20), nullable=True)
    email = Column(String(150), nullable=True)
    receives_email = Column(Boolean, nullable=False, default=True, server_default=text("true"))
    is_active = Column(Boolean, nullable=False, default=True, server_default=text("true"))
    created_at = Column(DateTime(timezone=True), nullable=False, server_default=func.now())
    updated_at = Column(DateTime(timezone=True), nullable=False, server_default=func.now(), onupdate=func.now())
    deleted_at = Column(DateTime(timezone=True), nullable=True)

    notifications = relationship("Notification", back_populates="contact", passive_deletes=True)

    def __repr__(self) -> str:
        return f"<EmergencyContact(id={self.id}, name='{self.name}', type='{self.type.value}')>"
