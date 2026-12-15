"""
Repositorio para la tabla `incidents` (Vigía).
Incluye filtros avanzados de historial, paginación y actualización de alarma/revisión.
"""
from datetime import datetime, timezone
from decimal import Decimal
from typing import Optional, List, Tuple
from sqlalchemy.orm import Session, joinedload

from app.models.incident import Incident
from app.models.camera import Camera
from app.models.enums import ReviewStatus


class IncidentRepository:
    def __init__(self, db: Session):
        self.db = db

    def get_by_id(self, incident_id: int) -> Optional[Incident]:
        return (
            self.db.query(Incident)
            .options(
                joinedload(Incident.camera),
                joinedload(Incident.category),
                joinedload(Incident.evidences),
            )
            .filter(Incident.id == incident_id)
            .first()
        )

    def get_paginated(
        self,
        skip: int = 0,
        limit: int = 20,
        camera_id: Optional[int] = None,
        zone_id: Optional[int] = None,
        category_id: Optional[int] = None,
        review_status: Optional[ReviewStatus] = None,
        alarm_active: Optional[bool] = None,
        start_date: Optional[datetime] = None,
        end_date: Optional[datetime] = None,
    ) -> Tuple[List[Incident], int]:
        query = self.db.query(Incident).options(
            joinedload(Incident.camera),
            joinedload(Incident.category),
            joinedload(Incident.evidences),
        )

        if camera_id is not None:
            query = query.filter(Incident.camera_id == camera_id)
        if zone_id is not None:
            query = query.join(Camera, Incident.camera_id == Camera.id).filter(Camera.zone_id == zone_id)
        if category_id is not None:
            query = query.filter(Incident.category_id == category_id)
        if review_status is not None:
            query = query.filter(Incident.review_status == review_status)
        if alarm_active is not None:
            query = query.filter(Incident.alarm_active == alarm_active)
        if start_date is not None:
            query = query.filter(Incident.occurred_at >= start_date)
        if end_date is not None:
            query = query.filter(Incident.occurred_at <= end_date)

        total = query.count()
        items = query.order_by(Incident.occurred_at.desc(), Incident.id.desc()).offset(skip).limit(limit).all()
        return items, total

    def create(
        self,
        camera_id: int,
        category_id: int,
        confidence: float,
        alarm_active: bool = True,
        review_status: ReviewStatus = ReviewStatus.PENDING,
    ) -> Incident:
        incident = Incident(
            camera_id=camera_id,
            category_id=category_id,
            confidence=Decimal(f"{confidence:.4f}"),
            alarm_active=alarm_active,
            review_status=review_status,
        )
        self.db.add(incident)
        self.db.commit()
        self.db.refresh(incident)
        return self.get_by_id(incident.id) or incident

    def silence(self, incident: Incident, user_id: int) -> Incident:
        incident.alarm_active = False
        incident.silenced_by = user_id
        incident.silenced_at = datetime.now(timezone.utc)
        self.db.commit()
        self.db.refresh(incident)
        return self.get_by_id(incident.id) or incident

    def review(
        self,
        incident: Incident,
        review_status: ReviewStatus,
        user_id: int,
        category_id: Optional[int] = None,
    ) -> Incident:
        incident.review_status = review_status
        incident.reviewed_by = user_id
        incident.reviewed_at = datetime.now(timezone.utc)
        if category_id is not None:
            incident.category_id = category_id
        self.db.commit()
        self.db.refresh(incident)
        return self.get_by_id(incident.id) or incident
