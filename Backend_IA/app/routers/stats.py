"""
Endpoints REST para Vistas Estadísticas y Resumen Operativo de Vigía (RF-23).
"""
from fastapi import APIRouter, Depends, status
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.core.database import get_db
from app.dependencies.auth import get_current_active_user
from app.models.user import User

router = APIRouter(prefix="/api/stats", tags=["Estadísticas"])


@router.get(
    "/overview",
    status_code=status.HTTP_200_OK,
    summary="Resumen general de incidentes y tiempos de respuesta",
    description="Excluye incidentes 'system_test'. Calcula totales por estado de revisión, alarmas activas y tiempo promedio de silenciado.",
)
def get_stats_overview(
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db),
):
    row = db.execute(
        text("""
            SELECT
                CAST(COUNT(*) AS INTEGER) AS total_incidents,
                CAST(COALESCE(SUM(CASE WHEN review_status = 'pending' THEN 1 ELSE 0 END), 0) AS INTEGER) AS pending_count,
                CAST(COALESCE(SUM(CASE WHEN review_status = 'confirmed' THEN 1 ELSE 0 END), 0) AS INTEGER) AS confirmed_count,
                CAST(COALESCE(SUM(CASE WHEN review_status = 'false_positive' THEN 1 ELSE 0 END), 0) AS INTEGER) AS false_positive_count,
                CAST(COALESCE(SUM(CASE WHEN alarm_active = true THEN 1 ELSE 0 END), 0) AS INTEGER) AS active_alarms_count
            FROM incidents
            WHERE review_status <> 'system_test';
        """)
    ).fetchone()

    # Calcular tiempo promedio de silenciado en segundos de forma portable (PG y SQLite)
    incidents_silenced = db.execute(
        text("""
            SELECT occurred_at, silenced_at
            FROM incidents
            WHERE review_status <> 'system_test' AND silenced_at IS NOT NULL;
        """)
    ).fetchall()

    avg_response_seconds = 0.0
    if incidents_silenced:
        from datetime import datetime
        diffs = []
        for occ, sil in incidents_silenced:
            if isinstance(occ, str):
                occ = datetime.fromisoformat(occ)
            if isinstance(sil, str):
                sil = datetime.fromisoformat(sil)
            diffs.append(max(0.0, (sil - occ).total_seconds()))
        if diffs:
            avg_response_seconds = round(sum(diffs) / len(diffs), 2)

    return {
        "total_incidents": (row[0] or 0) if row else 0,
        "pending_count": (row[1] or 0) if row else 0,
        "confirmed_count": (row[2] or 0) if row else 0,
        "false_positive_count": (row[3] or 0) if row else 0,
        "active_alarms_count": (row[4] or 0) if row else 0,
        "avg_silence_response_seconds": avg_response_seconds,
    }


@router.get(
    "/by-hour",
    status_code=status.HTTP_200_OK,
    summary="Estadísticas por franja horaria (v_incidents_by_hour)",
    description="Consulta la vista v_incidents_by_hour en PostgreSQL (excluye incidentes system_test).",
)
def get_stats_by_hour(
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db),
):
    rows = db.execute(text("SELECT hour_of_day, total_incidents FROM v_incidents_by_hour;")).fetchall()
    return [{"hour_of_day": r[0], "total_incidents": r[1]} for r in rows]


@router.get(
    "/by-category",
    status_code=status.HTTP_200_OK,
    summary="Estadísticas por categoría (v_incidents_by_category)",
    description="Consulta la vista v_incidents_by_category en PostgreSQL (excluye incidentes system_test).",
)
def get_stats_by_category(
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db),
):
    rows = db.execute(
        text("SELECT category_id, category_code, category_name, severity_level, total_incidents FROM v_incidents_by_category;")
    ).fetchall()
    return [
        {
            "category_id": r[0],
            "category_code": r[1],
            "category_name": r[2],
            "severity_level": r[3],
            "total_incidents": r[4],
        }
        for r in rows
    ]


@router.get(
    "/false-alarms",
    status_code=status.HTTP_200_OK,
    summary="Porcentaje de falsas alarmas (v_false_alarm_percentage)",
    description="Consulta la vista v_false_alarm_percentage en PostgreSQL.",
)
def get_stats_false_alarms(
    current_user: User = Depends(get_current_active_user),
    db: Session = Depends(get_db),
):
    row = db.execute(
        text("SELECT confirmed_count, false_positive_count, total_evaluated, false_alarm_percentage FROM v_false_alarm_percentage;")
    ).fetchone()
    if not row:
        return {"confirmed_count": 0, "false_positive_count": 0, "total_evaluated": 0, "false_alarm_percentage": 0.0}
    return {
        "confirmed_count": row[0] or 0,
        "false_positive_count": row[1] or 0,
        "total_evaluated": row[2] or 0,
        "false_alarm_percentage": float(row[3] or 0.0),
    }
