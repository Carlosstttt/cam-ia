"""
Esquemas Pydantic para Contactos de Emergencia (`emergency_contacts`) y Notificaciones (`notifications`).
"""
from datetime import datetime
from typing import Optional, List
from pydantic import BaseModel, EmailStr, Field, ConfigDict
from app.models.enums import ContactType, NotificationStatus


class EmergencyContactBase(BaseModel):
    name: str = Field(..., min_length=2, max_length=150, examples=["Guardia Garita Norte"])
    type: ContactType = Field(..., examples=[ContactType.GUARD])
    phone: Optional[str] = Field(None, max_length=20, examples=["+593999999999"])
    email: Optional[EmailStr] = Field(None, examples=["guardia@example.com"])
    receives_email: bool = Field(default=True)
    is_active: bool = Field(default=True)


class EmergencyContactCreate(EmergencyContactBase):
    pass


class EmergencyContactUpdate(BaseModel):
    name: Optional[str] = Field(None, min_length=2, max_length=150)
    type: Optional[ContactType] = None
    phone: Optional[str] = Field(None, max_length=20)
    email: Optional[EmailStr] = None
    receives_email: Optional[bool] = None
    is_active: Optional[bool] = None


class EmergencyContactResponse(BaseModel):
    id: int
    name: str
    type: ContactType
    phone: Optional[str] = None
    email: Optional[str] = None
    receives_email: bool
    is_active: bool
    created_at: datetime
    updated_at: datetime
    deleted_at: Optional[datetime] = None

    model_config = ConfigDict(from_attributes=True)


class EmergencyContactListResponse(BaseModel):
    items: List[EmergencyContactResponse]
    total: int
    page: int
    size: int
    pages: int


class NotificationResponse(BaseModel):
    id: int
    incident_id: int
    contact_id: Optional[int] = None
    recipient_email: str
    status: NotificationStatus
    sent_at: datetime

    model_config = ConfigDict(from_attributes=True)


class NotificationListResponse(BaseModel):
    items: List[NotificationResponse]
    total: int
    page: int
    size: int
    pages: int
