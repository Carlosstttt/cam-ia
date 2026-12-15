# SAFE VISION — Frontend Web

Interfaz web en **React + Vite + Tailwind CSS + Lucide React** conectada al backend FastAPI + IA (YOLO / MediaPipe / Vigía).

## Requisitos

- Node.js 18+ y npm
- Backend FastAPI corriendo en `http://127.0.0.1:8000` (el servidor de desarrollo Vite incluye proxy automático para `/api`, `/health` y `/ws`).

## Ejecución en desarrollo

```bash
cd frontend
npm install
npm run dev
```

La aplicación quedará disponible en `http://localhost:5173`.

## Compilación de producción

```bash
cd frontend
npm run build
```

Opcionalmente, copia `.env.example` a `.env` si el backend está en otro host o puerto (`VITE_API_BASE_URL`).
