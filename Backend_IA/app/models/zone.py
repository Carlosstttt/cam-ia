"""
Modelo ORM para la tabla zones del módulo infrastructure (Vigía).
Áreas físicas del recinto monitoreadas (RF-15).
"""
from sqlalchemy import Column, Integer, String, Boolean, DateTime, text
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func

from app.core.database import Base


class Zone(Base):
    __tablename__ = "zones"

    id = Column(Integer, primary_key=True, autoincrement=True)
    name = Column(String(100), nullable=False, unique=True)
    description = Column(String(255), nullable=True)
    is_active = Column(Boolean, nullable=False, default=True, server_default=text("true"))
    created_at = Column(DateTime(timezone=True), nullable=False, server_default=func.now())
    updated_at = Column(DateTime(timezone=True), nullable=False, server_default=func.now(), onupdate=func.now())
    deleted_at = Column(DateTime(timezone=True), nullable=True)

    cameras = relationship("Camera", back_populates="zone", passive_deletes=True)
    sirens = relationship("Siren", back_populates="zone", passive_deletes=True)

    def __repr__(self) -> str:
        return f"<Zone(id={self.id}, name='{self.name}', is_active={self.is_active})>"
