"""
Modelo ORM para la tabla notifications del módulo alerts_and_protocols (Vigía).
Bitácora de envío de notificaciones por correo electrónico (RF-10).
"""
from sqlalchemy import Column, Integer, String, DateTime, ForeignKey, Index
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func

from app.core.database import Base
from app.models.enums import NotificationStatus, pg_enum


class Notification(Base):
    __tablename__ = "notifications"
    __table_args__ = (
        Index("idx_notifications_incident", "incident_id"),
    )

    id = Column(Integer, primary_key=True, autoincrement=True)
    incident_id = Column(Integer, ForeignKey("incidents.id", ondelete="CASCADE"), nullable=False)
    contact_id = Column(Integer, ForeignKey("emergency_contacts.id", ondelete="SET NULL"), nullable=True)
    recipient_email = Column(String(150), nullable=False)
    status = Column(pg_enum(NotificationStatus, "notification_status"), nullable=False)
    sent_at = Column(DateTime(timezone=True), nullable=False, server_default=func.now())

    incident = relationship("Incident", back_populates="notifications")
    contact = relationship("EmergencyContact", back_populates="notifications")

    def __repr__(self) -> str:
        return f"<Notification(id={self.id}, incident_id={self.incident_id}, status='{self.status.value}')>"
