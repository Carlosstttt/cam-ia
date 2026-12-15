"""
Repositorio para `emergency_contacts` y `notifications` en Vigía.
"""
from datetime import datetime, timezone
from typing import Optional, List, Tuple
from sqlalchemy.orm import Session
from app.models.emergency_contact import EmergencyContact
from app.models.notification import Notification
from app.models.enums import ContactType, NotificationStatus
from app.schemas.contact import EmergencyContactCreate, EmergencyContactUpdate


class ContactRepository:
    def __init__(self, db: Session):
        self.db = db

    def get_by_id(self, contact_id: int) -> Optional[EmergencyContact]:
        return self.db.query(EmergencyContact).filter(EmergencyContact.id == contact_id).first()

    def get_active_email_recipients(self) -> List[EmergencyContact]:
        return (
            self.db.query(EmergencyContact)
            .filter(
                EmergencyContact.is_active.is_(True),
                EmergencyContact.deleted_at.is_(None),
                EmergencyContact.receives_email.is_(True),
                EmergencyContact.email.isnot(None),
            )
            .all()
        )

    def get_paginated(
        self,
        skip: int = 0,
        limit: int = 20,
        contact_type: Optional[ContactType] = None,
        is_active: Optional[bool] = None,
    ) -> Tuple[List[EmergencyContact], int]:
        query = self.db.query(EmergencyContact)
        if contact_type is not None:
            query = query.filter(EmergencyContact.type == contact_type)
        if is_active is not None:
            query = query.filter(EmergencyContact.is_active == is_active)

        total = query.count()
        items = query.order_by(EmergencyContact.id.asc()).offset(skip).limit(limit).all()
        return items, total

    def create(self, data: EmergencyContactCreate) -> EmergencyContact:
        contact = EmergencyContact(
            name=data.name.strip(),
            type=data.type,
            phone=data.phone.strip() if data.phone else None,
            email=data.email.lower().strip() if data.email else None,
            receives_email=data.receives_email,
            is_active=data.is_active,
        )
        self.db.add(contact)
        self.db.commit()
        self.db.refresh(contact)
        return contact

    def update(self, contact: EmergencyContact, data: EmergencyContactUpdate) -> EmergencyContact:
        if data.name is not None:
            contact.name = data.name.strip()
        if data.type is not None:
            contact.type = data.type
        if data.phone is not None:
            contact.phone = data.phone.strip()
        if data.email is not None:
            contact.email = data.email.lower().strip()
        if data.receives_email is not None:
            contact.receives_email = data.receives_email
        if data.is_active is not None:
            contact.is_active = data.is_active
            contact.deleted_at = None if data.is_active else datetime.now(timezone.utc)

        self.db.commit()
        self.db.refresh(contact)
        return contact

    def soft_delete(self, contact: EmergencyContact) -> EmergencyContact:
        contact.is_active = False
        contact.deleted_at = datetime.now(timezone.utc)
        self.db.commit()
        self.db.refresh(contact)
        return contact


class NotificationRepository:
    def __init__(self, db: Session):
        self.db = db

    def create(
        self,
        incident_id: int,
        contact_id: Optional[int],
        recipient_email: str,
        status: NotificationStatus,
    ) -> Notification:
        notif = Notification(
            incident_id=incident_id,
            contact_id=contact_id,
            recipient_email=recipient_email,
            status=status,
        )
        self.db.add(notif)
        self.db.commit()
        self.db.refresh(notif)
        return notif

    def get_paginated(
        self,
        skip: int = 0,
        limit: int = 20,
        incident_id: Optional[int] = None,
        status: Optional[NotificationStatus] = None,
    ) -> Tuple[List[Notification], int]:
        query = self.db.query(Notification)
        if incident_id is not None:
            query = query.filter(Notification.incident_id == incident_id)
        if status is not None:
            query = query.filter(Notification.status == status)

        total = query.count()
        items = query.order_by(Notification.sent_at.desc(), Notification.id.desc()).offset(skip).limit(limit).all()
        return items, total
