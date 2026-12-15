"""
Modelo ORM para la tabla protocols del módulo alerts_and_protocols (Vigía).
Protocolos de respuesta operativa estándar (RF-13, RF-16).
"""
from sqlalchemy import Column, Integer, String, Text, Boolean, DateTime, ForeignKey, text
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func

from app.core.database import Base


class Protocol(Base):
    __tablename__ = "protocols"

    id = Column(Integer, primary_key=True, autoincrement=True)
    category_id = Column(Integer, ForeignKey("incident_categories.id", ondelete="RESTRICT"), nullable=False)
    title = Column(String(150), nullable=False)
    steps = Column(Text, nullable=False)
    is_active = Column(Boolean, nullable=False, default=True, server_default=text("true"))
    created_at = Column(DateTime(timezone=True), nullable=False, server_default=func.now())
    updated_at = Column(DateTime(timezone=True), nullable=False, server_default=func.now(), onupdate=func.now())
    deleted_at = Column(DateTime(timezone=True), nullable=True)

    category = relationship("IncidentCategory", back_populates="protocols")

    def __repr__(self) -> str:
        return f"<Protocol(id={self.id}, category_id={self.category_id}, title='{self.title}')>"
