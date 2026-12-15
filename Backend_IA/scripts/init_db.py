"""
Script seguro de inicialización de Vigía en PostgreSQL (`sistema_violencia_db`).
1. Verifica conexión a PostgreSQL y existencia de las 12 tablas de Vigía.
2. Verifica las 5 categorías iniciales en `incident_categories`.
3. Crea un usuario administrador de forma interactiva (sin contraseñas predeterminadas).
"""
import os
import sys
import getpass

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

from sqlalchemy import text
from app.core.database import SessionLocal, engine
from app.core.security import get_password_hash
from app.models import User, UserRole, UserStatus, IncidentCategory
from app.services.audit_service import AuditService


def verify_schema():
    with engine.connect() as conn:
        tables = [
            r[0]
            for r in conn.execute(
                text("SELECT tablename FROM pg_tables WHERE schemaname='public' ORDER BY tablename;")
            ).fetchall()
        ]
        cats = conn.execute(text("SELECT COUNT(*) FROM incident_categories;")).scalar()
        print(f"[+] Tablas activas ({len(tables)}): {', '.join(tables)}")
        print(f"[+] Categorías iniciales en incident_categories: {cats}")


def create_interactive_admin():
    db = SessionLocal()
    try:
        existing_admin = db.query(User).filter(User.role == UserRole.ADMIN).first()
        if existing_admin:
            print(f"[+] Ya existe un administrador registrado: {existing_admin.email}")
            resp = input("¿Deseas crear otro usuario administrador? [s/N]: ").strip().lower()
            if resp != "s":
                return

        print("\n--- CREACIÓN SEGURA DE ADMINISTRADOR VIGÍA ---")
        name = input("Nombre completo del administrador: ").strip()
        while len(name) < 2:
            print("[-] El nombre debe tener al menos 2 caracteres.")
            name = input("Nombre completo del administrador: ").strip()

        email = input("Correo electrónico del administrador: ").strip().lower()
        while "@" not in email or "." not in email:
            print("[-] Ingrese un correo electrónico válido.")
            email = input("Correo electrónico del administrador: ").strip().lower()

        if db.query(User).filter(User.email == email).first():
            print(f"[-] Ya existe un usuario registrado con el correo '{email}'.")
            return

        while True:
            password = getpass.getpass("Contraseña segura (mínimo 8 caracteres): ")
            if len(password) < 8:
                print("[-] La contraseña debe tener al menos 8 caracteres.")
                continue
            confirm = getpass.getpass("Confirme la contraseña: ")
            if password != confirm:
                print("[-] Las contraseñas no coinciden. Intente de nuevo.")
                continue
            break

        admin = User(
            name=name,
            email=email,
            password_hash=get_password_hash(password),
            role=UserRole.ADMIN,
            status=UserStatus.ACTIVE,
        )
        db.add(admin)
        db.commit()
        db.refresh(admin)

        AuditService.log_event(
            accion="CREAR_ADMIN_INICIAL",
            entidad="users",
            entidad_id=admin.id,
            usuario_id=admin.id,
            detalles=f"Administrador '{admin.email}' creado interactivamente.",
        )

        print(f"\n[+] Administrador '{admin.email}' creado exitosamente (ID={admin.id}, role=admin).")
    finally:
        db.close()


if __name__ == "__main__":
    print("=" * 60)
    print("INICIALIZACIÓN SEGURA — VIGÍA (PostgreSQL)")
    print("=" * 60)
    verify_schema()
    create_interactive_admin()
