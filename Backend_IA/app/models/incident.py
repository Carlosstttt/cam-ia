"""
Modelo ORM para la tabla incidents del módulo incidents_and_evidence (Vigía).
Tabla central de bitácora de incidentes confirmados, alarma, silenciado y revisión humana.
"""
from sqlalchemy import (
    Column, Integer, Numeric, Boolean, DateTime,
    ForeignKey, CheckConstraint, Index, text
)
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func

from app.core.database import Base
from app.models.enums import ReviewStatus, pg_enum


class Incident(Base):
    __tablename__ = "incidents"
    __table_args__ = (
        CheckConstraint("confidence BETWEEN 0 AND 1", name="chk_incidents_confidence"),
        Index("idx_incidents_occurred_at", "occurred_at"),
    )

    id = Column(Integer, primary_key=True, autoincrement=True)
    camera_id = Column(Integer, ForeignKey("cameras.id", ondelete="RESTRICT"), nullable=False)
    category_id = Column(Integer, ForeignKey("incident_categories.id", ondelete="RESTRICT"), nullable=False)
    confidence = Column(Numeric(5, 4), nullable=False)
    occurred_at = Column(DateTime(timezone=True), nullable=False, server_default=func.now())
    alarm_active = Column(Boolean, nullable=False, default=True, server_default=text("true"))
    silenced_by = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    silenced_at = Column(DateTime(timezone=True), nullable=True)
    review_status = Column(
        pg_enum(ReviewStatus, "review_status"),
        nullable=False,
        default=ReviewStatus.PENDING,
        server_default=text("'pending'")
    )
    reviewed_by = Column(Integer, ForeignKey("users.id", ondelete="SET NULL"), nullable=True)
    reviewed_at = Column(DateTime(timezone=True), nullable=True)
    created_at = Column(DateTime(timezone=True), nullable=False, server_default=func.now())
    updated_at = Column(DateTime(timezone=True), nullable=False, server_default=func.now(), onupdate=func.now())

    camera = relationship("Camera", back_populates="incidents")
    category = relationship("IncidentCategory", back_populates="incidents")
    silencer = relationship("User", back_populates="silenced_incidents", foreign_keys=[silenced_by])
    reviewer = relationship("User", back_populates="reviewed_incidents", foreign_keys=[reviewed_by])
    evidences = relationship("Evidence", back_populates="incident", passive_deletes=True)
    notifications = relationship(
        "Notification",
        back_populates="incident",
        cascade="all, delete-orphan",
        passive_deletes=True
    )

    def __repr__(self) -> str:
        return f"<Incident(id={self.id}, camera_id={self.camera_id}, category_id={self.category_id}, status='{self.review_status.value}')>"
