"""
Configuración global de fixtures para Pytest — Esquema Vigía.
Garantiza un entorno de base de datos SQLite aislado para todas las pruebas.
"""
from decimal import Decimal
import pytest
from sqlalchemy import create_engine, event, text
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool
from fastapi.testclient import TestClient

from app.main import app
from app.core.database import Base, get_db
from app.models import IncidentCategory, SeverityLevel

TEST_DATABASE_URL = "sqlite:///:memory:"

engine_test = create_engine(
    TEST_DATABASE_URL,
    connect_args={"check_same_thread": False},
    poolclass=StaticPool,
)


@event.listens_for(engine_test, "connect")
def set_sqlite_pragma(dbapi_connection, connection_record):
    cursor = dbapi_connection.cursor()
    cursor.execute("PRAGMA foreign_keys=ON")
    cursor.close()


TestingSessionLocal = sessionmaker(autocommit=False, autoflush=False, bind=engine_test)


@pytest.fixture(scope="session", autouse=True)
def setup_test_database():
    """Crea las 12 tablas, las 5 categorías semilla y las vistas estadísticas en SQLite de pruebas."""
    Base.metadata.create_all(bind=engine_test)
    session = TestingSessionLocal()
    try:
        if session.query(IncidentCategory).count() == 0:
            session.add_all([
                IncidentCategory(code="PHYSICAL_ASSAULT", name="Agresión física", severity_level=SeverityLevel.HIGH, confidence_threshold=Decimal("0.75"), persistence_ms=1000),
                IncidentCategory(code="ARMED_ASSAULT", name="Agresión armada", severity_level=SeverityLevel.CRITICAL, confidence_threshold=Decimal("0.75"), persistence_ms=500),
                IncidentCategory(code="WEAPON_DETECTED", name="Arma detectada", severity_level=SeverityLevel.CRITICAL, confidence_threshold=Decimal("0.75"), persistence_ms=500),
                IncidentCategory(code="SUSPICIOUS_BEHAVIOR", name="Conducta sospechosa", severity_level=SeverityLevel.MEDIUM, confidence_threshold=Decimal("0.80"), persistence_ms=2000),
                IncidentCategory(code="ACCIDENTAL_FALL", name="Caída accidental", severity_level=SeverityLevel.MEDIUM, confidence_threshold=Decimal("0.75"), persistence_ms=2000),
            ])
            session.commit()

        # Vistas equivalentes en SQLite para probar endpoints de estadísticas en tests aislados
        session.execute(text("""
            CREATE VIEW IF NOT EXISTS v_incidents_by_hour AS
            SELECT CAST(strftime('%H', occurred_at) AS INTEGER) AS hour_of_day,
                   COUNT(*) AS total_incidents
            FROM incidents
            WHERE review_status <> 'system_test'
            GROUP BY CAST(strftime('%H', occurred_at) AS INTEGER)
            ORDER BY hour_of_day;
        """))
        session.execute(text("""
            CREATE VIEW IF NOT EXISTS v_incidents_by_category AS
            SELECT ic.id AS category_id,
                   ic.code AS category_code,
                   ic.name AS category_name,
                   ic.severity_level AS severity_level,
                   COUNT(i.id) AS total_incidents
            FROM incident_categories ic
            LEFT JOIN incidents i
                ON i.category_id = ic.id
                AND i.review_status <> 'system_test'
            WHERE ic.deleted_at IS NULL
            GROUP BY ic.id, ic.code, ic.name, ic.severity_level
            ORDER BY total_incidents DESC, ic.id ASC;
        """))
        session.execute(text("""
            CREATE VIEW IF NOT EXISTS v_false_alarm_percentage AS
            SELECT
                SUM(CASE WHEN review_status = 'confirmed' THEN 1 ELSE 0 END) AS confirmed_count,
                SUM(CASE WHEN review_status = 'false_positive' THEN 1 ELSE 0 END) AS false_positive_count,
                SUM(CASE WHEN review_status IN ('confirmed', 'false_positive') THEN 1 ELSE 0 END) AS total_evaluated,
                COALESCE(
                    ROUND(
                        (SUM(CASE WHEN review_status = 'false_positive' THEN 1 ELSE 0 END) * 100.0) /
                        NULLIF(SUM(CASE WHEN review_status IN ('confirmed', 'false_positive') THEN 1 ELSE 0 END), 0),
                        2
                    ),
                    0.0
                ) AS false_alarm_percentage
            FROM incidents;
        """))
        session.commit()
    finally:
        session.close()

    yield
    Base.metadata.drop_all(bind=engine_test)


@pytest.fixture
def db():
    session = TestingSessionLocal()
    try:
        yield session
    finally:
        session.close()


@pytest.fixture(scope="session")
def client():
    def override_get_db():
        session = TestingSessionLocal()
        try:
            yield session
        finally:
            session.close()

    app.dependency_overrides[get_db] = override_get_db
    with TestClient(app) as test_client:
        yield test_client
    app.dependency_overrides.clear()
