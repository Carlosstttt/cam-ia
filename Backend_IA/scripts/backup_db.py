"""
Script para generar respaldos completos de PostgreSQL (`sistema_violencia_db`) mediante pg_dump.
RNF-10: Copias de seguridad automatizadas de la base de datos.
"""
import os
import sys
import subprocess
from datetime import datetime

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

from app.core.config import settings


def find_pg_dump() -> str:
    candidates = [
        r"C:\Program Files\PostgreSQL\18\bin\pg_dump.exe",
        r"C:\Program Files\PostgreSQL\17\bin\pg_dump.exe",
        r"C:\Program Files\PostgreSQL\16\bin\pg_dump.exe",
        "pg_dump",
    ]
    for c in candidates:
        if c == "pg_dump" or os.path.exists(c):
            return c
    raise FileNotFoundError("No se encontró pg_dump.exe en el sistema.")


def run_backup() -> str:
    os.makedirs(settings.BACKUPS_DIR, exist_ok=True)
    ts = datetime.now().strftime("%Y%m%d_%H%M%S")
    backup_path = os.path.abspath(os.path.join(settings.BACKUPS_DIR, f"{settings.DB_NAME}_backup_{ts}.sql"))

    pg_dump = find_pg_dump()
    env = os.environ.copy()
    env["PGPASSWORD"] = settings.DB_PASSWORD

    cmd = [
        pg_dump,
        "-h", settings.DB_HOST,
        "-p", str(settings.DB_PORT),
        "-U", settings.DB_USER,
        "-d", settings.DB_NAME,
        "--format=plain",
        "--no-owner",
        "--no-privileges",
        "-f", backup_path,
    ]
    res = subprocess.run(cmd, env=env, capture_output=True, text=True)
    if res.returncode != 0:
        raise RuntimeError(f"Error ejecutando pg_dump: {res.stderr}")

    print(f"[+] Respaldo creado exitosamente: {backup_path} ({os.path.getsize(backup_path)} bytes)")
    return backup_path


if __name__ == "__main__":
    run_backup()
