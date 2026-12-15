"""
Modelo ORM para la tabla sirens del módulo infrastructure (Vigía).
Sirenas o parlantes físicos Arduino vía Serial o Bluetooth (RF-08, RF-12, RNF-08).
"""
from sqlalchemy import Column, Integer, String, Boolean, DateTime, ForeignKey, text
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func

from app.core.database import Base
from app.models.enums import HardwareConnectionType, ConnectionStatus, pg_enum


class Siren(Base):
    __tablename__ = "sirens"

    id = Column(Integer, primary_key=True, autoincrement=True)
    zone_id = Column(Integer, ForeignKey("zones.id", ondelete="SET NULL"), nullable=True)
    name = Column(String(100), nullable=False, unique=True)
    connection_type = Column(pg_enum(HardwareConnectionType, "hardware_connection_type"), nullable=False)
    port = Column(String(50), nullable=True)
    bluetooth_address = Column(String(17), nullable=True)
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

    zone = relationship("Zone", back_populates="sirens")

    def __repr__(self) -> str:
        return f"<Siren(id={self.id}, name='{self.name}', connection_type='{self.connection_type.value}', status='{self.status.value}')>"
