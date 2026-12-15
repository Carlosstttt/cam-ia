"""
Repositorio para la tabla `evidence` (Vigía).
"""
from datetime import datetime
from typing import List, Optional
from sqlalchemy.orm import Session
from app.models.evidence import Evidence
from app.models.enums import EvidenceType


class EvidenceRepository:
    def __init__(self, db: Session):
        self.db = db

    def get_by_id(self, evidence_id: int) -> Optional[Evidence]:
        return self.db.query(Evidence).filter(Evidence.id == evidence_id).first()

    def get_by_incident(self, incident_id: int) -> List[Evidence]:
        return self.db.query(Evidence).filter(Evidence.incident_id == incident_id).order_by(Evidence.id.asc()).all()

    def create(self, incident_id: int, evidence_type: EvidenceType, file_path: str) -> Evidence:
        ev = Evidence(
            incident_id=incident_id,
            type=evidence_type,
            file_path=file_path,
        )
        self.db.add(ev)
        self.db.commit()
        self.db.refresh(ev)
        return ev

    def get_older_than(self, cutoff_dt: datetime) -> List[Evidence]:
        return self.db.query(Evidence).filter(Evidence.created_at < cutoff_dt).all()

    def delete(self, evidence: Evidence) -> None:
        self.db.delete(evidence)
        self.db.commit()
