import subprocess
import time
import urllib.request

print("[*] Iniciando 'npm run start:dev'...")
proc = subprocess.Popen(
    ["npm.cmd", "run", "start:dev"],
    stdout=subprocess.PIPE,
    stderr=subprocess.PIPE,
    text=True,
    shell=True,
)

try:
    # Esperar hasta 15 segundos a que Uvicorn abra el puerto 8000
    last_err = None
    for _ in range(30):
        try:
            with urllib.request.urlopen("http://127.0.0.1:8000/", timeout=2) as res:
                print(f"[OK] GET http://localhost:8000/ -> Status {res.status}")
                print(f"     Body: {res.read().decode('utf-8')[:100]}...")
                last_err = None
                break
        except Exception as e:
            last_err = e
            time.sleep(0.5)
    if last_err is not None:
        raise last_err

    with urllib.request.urlopen("http://127.0.0.1:8000/docs", timeout=5) as res_docs:
        print(f"[OK] GET http://localhost:8000/docs -> Status {res_docs.status}")

    print("\n[ÉXITO] 'npm run start:dev' arrancó FastAPI y respondió en todos los endpoints requeridos.")
finally:
    subprocess.call(["taskkill", "/F", "/T", "/PID", str(proc.pid)], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL)
