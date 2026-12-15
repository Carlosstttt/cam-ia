"""
Modelo ORM para la tabla incident_categories del módulo incidents_and_evidence (Vigía).
Catálogo parametrizable de amenazas con umbrales y persistencia temporal (RF-03, RF-05, RF-07, RF-19).
"""
from decimal import Decimal
from sqlalchemy import (
    Column, Integer, String, Numeric, Boolean, DateTime,
    CheckConstraint, text
)
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func

from app.core.database import Base
from app.models.enums import SeverityLevel, pg_enum


class IncidentCategory(Base):
    __tablename__ = "incident_categories"
    __table_args__ = (
        CheckConstraint("confidence_threshold BETWEEN 0 AND 1", name="chk_categories_threshold"),
    )

    id = Column(Integer, primary_key=True, autoincrement=True)
    code = Column(String(40), nullable=False, unique=True)
    name = Column(String(100), nullable=False)
    severity_level = Column(pg_enum(SeverityLevel, "severity_level"), nullable=False)
    confidence_threshold = Column(
        Numeric(3, 2),
        nullable=False,
        default=Decimal("0.75"),
        server_default=text("0.75")
    )
    persistence_ms = Column(Integer, nullable=False, default=1000, server_default=text("1000"))
    is_active = Column(Boolean, nullable=False, default=True, server_default=text("true"))
    created_at = Column(DateTime(timezone=True), nullable=False, server_default=func.now())
    updated_at = Column(DateTime(timezone=True), nullable=False, server_default=func.now(), onupdate=func.now())
    deleted_at = Column(DateTime(timezone=True), nullable=True)

    incidents = relationship("Incident", back_populates="category", passive_deletes=True)
    protocols = relationship("Protocol", back_populates="category", passive_deletes=True)

    def __repr__(self) -> str:
        return f"<IncidentCategory(id={self.id}, code='{self.code}', severity='{self.severity_level.value}')>"
