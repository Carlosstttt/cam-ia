"""
Modelo ORM para la tabla evidence del módulo incidents_and_evidence (Vigía).
Evidencia forense privada asociada a incidentes (RF-06, RNF-10, RNF-12).
"""
from sqlalchemy import Column, Integer, String, DateTime, ForeignKey
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func

from app.core.database import Base
from app.models.enums import EvidenceType, pg_enum


class Evidence(Base):
    __tablename__ = "evidence"

    id = Column(Integer, primary_key=True, autoincrement=True)
    incident_id = Column(Integer, ForeignKey("incidents.id", ondelete="RESTRICT"), nullable=False)
    type = Column(pg_enum(EvidenceType, "evidence_type"), nullable=False)
    file_path = Column(String(500), nullable=False, unique=True)
    created_at = Column(DateTime(timezone=True), nullable=False, server_default=func.now())

    incident = relationship("Incident", back_populates="evidences")

    def __repr__(self) -> str:
        return f"<Evidence(id={self.id}, incident_id={self.incident_id}, type='{self.type.value}')>"
