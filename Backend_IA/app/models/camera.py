"""
Modelo ORM para la tabla cameras del módulo infrastructure (Vigía).
RF-01, RF-04, RF-22, RNF-03, RNF-09, RNF-13.
"""
from sqlalchemy import (
    Column, Integer, String, Boolean, DateTime,
    ForeignKey, CheckConstraint, text
)
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func

from app.core.database import Base
from app.models.enums import VideoSourceType, ConnectionStatus, pg_enum


class Camera(Base):
    __tablename__ = "cameras"
    __table_args__ = (
        CheckConstraint("fps BETWEEN 15 AND 30", name="chk_cameras_fps"),
    )

    id = Column(Integer, primary_key=True, autoincrement=True)
    zone_id = Column(Integer, ForeignKey("zones.id", ondelete="RESTRICT"), nullable=False)
    name = Column(String(100), nullable=False, unique=True)
    source_type = Column(pg_enum(VideoSourceType, "video_source_type"), nullable=False)
    source = Column(String(500), nullable=False)
    fps = Column(Integer, nullable=False, default=15, server_default=text("15"))
    captures_audio = Column(Boolean, nullable=False, default=False, server_default=text("false"))
    status = Column(
        pg_enum(ConnectionStatus, "connection_status"),
        nullable=False,
        default=ConnectionStatus.DISCONNECTED,
        server_default=text("'disconnected'")
    )
    is_active = Column(Boolean, nullable=False, default=True, server_default=text("true"))
    created_at = Column(DateTime(timezone=True), nullable=False, server_default=func.now())
    updated_at = Column(DateTime(timezone=True), nullable=False, server_default=func.now(), onupdate=func.now())
    deleted_at = Column(DateTime(timezone=True), nullable=True)

    zone = relationship("Zone", back_populates="cameras")
    incidents = relationship("Incident", back_populates="camera", passive_deletes=True)

    def __repr__(self) -> str:
        return f"<Camera(id={self.id}, name='{self.name}', source_type='{self.source_type.value}', status='{self.status.value}')>"
