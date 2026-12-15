"""
Script CLI seguro para cambiar la contraseña de un usuario administrador de Vigía.
"""
import os
import sys
import getpass

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

from app.core.database import SessionLocal
from app.models.user import User
from app.models.enums import UserRole
from app.core.security import get_password_hash
from app.services.audit_service import AuditService


def change_admin_password():
    print("=" * 60)
    print("CAMBIO SEGURO DE CONTRASEÑA DE ADMINISTRADOR (VIGÍA)")
    print("=" * 60)

    email = input("Ingrese el correo electrónico del administrador: ").strip().lower()
    if not email:
        print("[-] Debe especificar un correo electrónico.")
        return

    db = SessionLocal()
    try:
        user = db.query(User).filter(User.email == email).first()
        if not user:
            print(f"[-] Error: Usuario '{email}' no encontrado en la base de datos.")
            return

        if user.role != UserRole.ADMIN:
            print(f"[-] Error: El usuario '{email}' no tiene rol 'admin' (rol actual: '{user.role.value}').")
            return

        print(f"[+] Administrador localizado: {user.name} ({user.email})")

        new_password = getpass.getpass("Ingrese la nueva contraseña segura (mínimo 8 caracteres): ")
        if len(new_password) < 8:
            print("[-] Error: La contraseña debe tener al menos 8 caracteres.")
            return

        confirm_password = getpass.getpass("Confirme la nueva contraseña: ")
        if new_password != confirm_password:
            print("[-] Error: Las contraseñas no coinciden.")
            return

        user.password_hash = get_password_hash(new_password)
        db.commit()

        AuditService.log_event(
            accion="RESET_PASSWORD_CLI",
            entidad="users",
            entidad_id=user.id,
            usuario_id=user.id,
            detalles=f"Contraseña de administrador '{user.email}' actualizada vía CLI.",
        )

        print(f"\n[+] Contraseña actualizada con éxito para '{user.email}'.")
    finally:
        db.close()


if __name__ == "__main__":
    change_admin_password()
