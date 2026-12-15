"""
Script seguro para restaurar un respaldo SQL de PostgreSQL (`sistema_violencia_db`) mediante psql.
Uso: python scripts/restore_db.py backups/archivo.sql
"""
import os
import sys
import subprocess

sys.path.insert(0, os.path.abspath(os.path.join(os.path.dirname(__file__), "..")))

from app.core.config import settings


def find_psql() -> str:
    candidates = [
        r"C:\Program Files\PostgreSQL\18\bin\psql.exe",
        r"C:\Program Files\PostgreSQL\17\bin\psql.exe",
        r"C:\Program Files\PostgreSQL\16\bin\psql.exe",
        "psql",
    ]
    for c in candidates:
        if c == "psql" or os.path.exists(c):
            return c
    raise FileNotFoundError("No se encontró psql.exe en el sistema.")


def restore_backup(sql_file: str):
    if not os.path.exists(sql_file):
        raise FileNotFoundError(f"Archivo de respaldo no encontrado: {sql_file}")

    print("=" * 60)
    print(f"RESTAURACIÓN DE BASE DE DATOS: {settings.DB_NAME}")
    print(f"Archivo origen: {os.path.abspath(sql_file)}")
    print("=" * 60)
    confirm = input("Esta acción restaurará el archivo SQL sobre la base configurada. ¿Continuar? [s/N]: ").strip().lower()
    if confirm != "s":
        print("[-] Restauración cancelada.")
        return

    psql = find_psql()
    env = os.environ.copy()
    env["PGPASSWORD"] = settings.DB_PASSWORD

    cmd = [
        psql,
        "-h", settings.DB_HOST,
        "-p", str(settings.DB_PORT),
        "-U", settings.DB_USER,
        "-d", settings.DB_NAME,
        "-v", "ON_ERROR_STOP=1",
        "-f", os.path.abspath(sql_file),
    ]
    res = subprocess.run(cmd, env=env, capture_output=True, text=True)
    if res.returncode != 0:
        raise RuntimeError(f"Error restaurando respaldo: {res.stderr}")

    print("[+] Restauración completada correctamente.")


if __name__ == "__main__":
    if len(sys.argv) < 2:
        print("Uso: python scripts/restore_db.py <ruta_al_archivo.sql>")
        sys.exit(1)
    restore_backup(sys.argv[1])
