"""
Endpoints REST para Términos y Condiciones versionados (`terms_and_conditions`)
y registro auditable de aceptaciones por usuario (`terms_acceptances`).
"""
from datetime import datetime, timezone
from typing import List
from fastapi import APIRouter, Depends, Request, status, HTTPException
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.dependencies.auth import get_current_active_user, require_roles
from app.models.user import User, TermsAndConditions, TermsAcceptance
from app.models.enums import UserRole
from app.schemas.terms import (
    TermsCreate,
    TermsResponse,
    TermsAcceptRequest,
    TermsAcceptanceResponse,
    UserTermsStatusResponse,
)
from app.services.audit_service import AuditService

router = APIRouter(prefix="/api/terms", tags=["Términos y Condiciones"])


@router.get(
    "/current",
    response_model=TermsResponse,
    status_code=status.HTTP_200_OK,
    summary="Obtener versión vigente de Términos y Condiciones",
)
def get_current_terms(db: Session = Depends(get_db)) -> TermsResponse:
    terms = (
        db.query(TermsAndConditions)
        .filter(TermsAndConditions.is_current.is_(True))
        .order_by(TermsAndConditions.published_at.desc())
        .first()
    )
    if not terms:
        raise HTTPException(status_code=404, detail="No hay ninguna versión vigente de Términos y Condiciones publicada.")
    return TermsResponse.model_validate(terms)


@router.get(
    "",
    response_model=List[TermsResponse],
    status_code=status.HTTP_200_OK,
    summary="Listar todas las versiones de Términos y Condiciones",
)
def list_terms(
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db),
) -> List[TermsResponse]:
    rows = db.query(TermsAndConditions).order_by(TermsAndConditions.id.desc()).all()
    return [TermsResponse.model_validate(t) for t in rows]


@router.post(
    "",
    response_model=TermsResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Publicar nueva versión de Términos y Condiciones",
    description="Exclusivo para admin. Las versiones son inmutables; si is_current=True, desmarca las anteriores.",
)
def publish_terms(
    body: TermsCreate,
    request: Request,
    current_user: User = Depends(require_roles([UserRole.ADMIN])),
    db: Session = Depends(get_db),
) -> TermsResponse:
    existing = db.query(TermsAndConditions).filter(TermsAndConditions.version == body.version.strip()).first()
    if existing:
        raise HTTPException(status_code=400, detail=f"La versión '{body.version}' ya existe.")

    if body.is_current:
        db.query(TermsAndConditions).filter(TermsAndConditions.is_current.is_(True)).update({"is_current": False})

    terms = TermsAndConditions(
        version=body.version.strip(),
        title=body.title.strip(),
        content=body.content.strip(),
        is_current=body.is_current,
    )
    db.add(terms)
    db.commit()
    db.refresh(terms)

    AuditService.log_event(
        accion="PUBLICAR_TERMINOS",
        entidad="terms_and_conditions",
        entidad_id=terms.id,
        usuario_id=current_user.id,
        detalles=f"Versión '{terms.version}' publicada (is_current={terms.is_current}).",
        ip_origen=request.client.host if request.client else None,
    )
    return TermsResponse.model_validate(terms)


@router.get(
    "/my-status",
    response_model=UserTermsStatusResponse,
    status_code=status.HTTP_200_OK,
    summary="Consultar si el usuario actual aceptó la versión vigente",
)
def get_my_terms_status(
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db),
) -> UserTermsStatusResponse:
    current = db.query(TermsAndConditions).filter(TermsAndConditions.is_current.is_(True)).first()
    if not current:
        return UserTermsStatusResponse(has_current_terms=False, accepted=True)

    acc = (
        db.query(TermsAcceptance)
        .filter(TermsAcceptance.user_id == current_user.id, TermsAcceptance.terms_id == current.id)
        .first()
    )
    return UserTermsStatusResponse(
        has_current_terms=True,
        current_terms_id=current.id,
        current_version=current.version,
        accepted=bool(acc and acc.accepted),
        accepted_at=acc.accepted_at if acc else None,
    )


@router.post(
    "/{terms_id}/accept",
    response_model=TermsAcceptanceResponse,
    status_code=status.HTTP_200_OK,
    summary="Registrar aceptación (o rechazo) de una versión de Términos y Condiciones",
)
def accept_terms(
    terms_id: int,
    body: TermsAcceptRequest,
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db),
) -> TermsAcceptanceResponse:
    terms = db.query(TermsAndConditions).filter(TermsAndConditions.id == terms_id).first()
    if not terms:
        raise HTTPException(status_code=404, detail=f"Versión de términos {terms_id} no encontrada.")

    existing = (
        db.query(TermsAcceptance)
        .filter(TermsAcceptance.user_id == current_user.id, TermsAcceptance.terms_id == terms_id)
        .first()
    )
    if existing:
        existing.accepted = body.accepted
        existing.accepted_at = datetime.now(timezone.utc)
        db.commit()
        db.refresh(existing)
        return TermsAcceptanceResponse.model_validate(existing)

    acc = TermsAcceptance(
        user_id=current_user.id,
        terms_id=terms_id,
        accepted=body.accepted,
    )
    db.add(acc)
    db.commit()
    db.refresh(acc)
    return TermsAcceptanceResponse.model_validate(acc)
