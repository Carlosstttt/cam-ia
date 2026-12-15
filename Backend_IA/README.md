# Vigía — Sistema de Detección de Violencia, Pánico y Asistencia (Backend)

Backend modular desarrollado con **FastAPI**, **PostgreSQL 18**, **SQLAlchemy**, **Alembic**, **OpenCV**, **Ultralytics YOLOv8** y **Google MediaPipe**, estructurado bajo el esquema de base de datos **Vigía** (`database/vigia.dbml`: 12 tablas, 12 relaciones, 10 enums y 3 vistas estadísticas).

---

## 📁 Arquitectura del Proyecto

```text
BACKEND-IA/
│
├── alembic/
│   ├── env.py                                      # Configuración de Alembic vinculada a Base.metadata
│   └── versions/
│       └── f226974eced6_vigia_initial_schema.py    # Migración inicial Vigía (12 tablas, 10 enums, 5 semillas, 3 vistas)
│
├── app/
│   ├── main.py                                     # Punto de entrada FastAPI, CORS, lifespan y routers
│   ├── core/
│   │   ├── config.py                               # Variables de entorno (.env)
│   │   ├── database.py                             # Motor SQLAlchemy y get_db
│   │   └── security.py                             # Bcrypt, JWT Access/Refresh y revocación
│   │
│   ├── models/                                     # 12 tablas + 10 enums PostgreSQL (Vigía)
│   │   ├── enums.py                                # 10 enums del DBML
│   │   ├── user.py                                 # users, terms_and_conditions, terms_acceptances
│   │   ├── zone.py                                 # zones
│   │   ├── camera.py                               # cameras
│   │   ├── siren.py                                # sirens
│   │   ├── incident_category.py                    # incident_categories
│   │   ├── incident.py                             # incidents
│   │   ├── evidence.py                             # evidence
│   │   ├── emergency_contact.py                    # emergency_contacts
│   │   ├── notification.py                         # notifications
│   │   └── protocol.py                             # protocols
│   │
│   ├── schemas/                                    # Esquemas Pydantic v2 (auth, user, zone, camera, ai, health)
│   ├── repositories/                               # Acceso a datos (user, zone, camera)
│   ├── services/                                   # Lógica de negocio y logs (auth, user, zone, camera, audit_service)
│   ├── dependencies/                               # Dependencias JWT y RBAC (admin, operator, auditor)
│   ├── routers/                                    # Controladores REST (health, auth, users, zones, cameras, ai, stats)
│   ├── cameras/                                    # Captura OpenCV en segundo plano y streaming MJPEG
│   └── ai/                                         # YOLOv8n, MediaPipe Pose y detectores temporales/heurísticos
│
├── backups/                                        # Respaldos SQL generados con pg_dump
├── database/
│   └── vigia.dbml                                  # Esquema fuente de verdad Vigía
├── logs/                                           # Logs estructurados de seguridad, hardware y correo (RNF-08)
├── scripts/
│   ├── init_db.py                                  # Verificación de esquema y alta interactiva de administrador
│   ├── change_admin_password.py                    # Cambio seguro de contraseña de administrador
│   ├── test_db_connection.py                       # Diagnóstico de conectividad PostgreSQL
│   └── test_npm_start.py                           # Prueba de arranque de npm run start:dev
├── storage/                                        # Almacenamiento privado de evidencias (images/, videos/)
├── tests/                                          # Suite de 47 pruebas automatizadas (Pytest)
├── .env.example
├── alembic.ini
├── package.json
└── requirements.txt
```

---

## 🗄️ Diagrama de Relaciones (Vigía — 12 Tablas, 12 Relaciones)

```mermaid
erDiagram
    users ||--o{ terms_acceptances : "accepts (CASCADE)"
    terms_and_conditions ||--o{ terms_acceptances : "versioned_in (RESTRICT)"
    users ||--o{ incidents : "silences (SET NULL)"
    users ||--o{ incidents : "reviews (SET NULL)"

    zones ||--o{ cameras : "contains (RESTRICT)"
    zones ||--o{ sirens : "hosts (SET NULL)"

    cameras ||--o{ incidents : "captures (RESTRICT)"
    incident_categories ||--o{ incidents : "classifies (RESTRICT)"
    incident_categories ||--o{ protocols : "defines (RESTRICT)"

    incidents ||--o{ evidence : "backs_up (RESTRICT)"
    incidents ||--o{ notifications : "triggers (CASCADE)"
    emergency_contacts ||--o{ notifications : "receives (SET NULL)"
```

---

## 📖 Diccionario de Datos

### Módulos y Tablas
| Módulo | Tabla | Propósito | Regla de Borrado |
|---|---|---|---|
| `users_and_terms` | `users` | Cuentas JWT (`admin`, `operator`, `auditor`) | Lógico (`status = 'inactive'`, `deleted_at`) |
| `users_and_terms` | `terms_and_conditions` | Versiones legales de Términos y Condiciones | Inmutable (`RESTRICT` ante aceptaciones) |
| `users_and_terms` | `terms_acceptances` | Bitácora única `(user_id, terms_id)` de consentimientos | `CASCADE` desde `users`, `RESTRICT` desde `terms` |
| `infrastructure` | `zones` | Áreas físicas del recinto (`RF-15`) | Lógico (`is_active`, `deleted_at`) |
| `infrastructure` | `cameras` | Cámaras `webcam` / `rtsp`, FPS `15..30`, estado en vivo | Lógico (`is_active`, `deleted_at`) |
| `infrastructure` | `sirens` | Sirenas Arduino (`serial` / `bluetooth`) por zona o general | Lógico (`is_active`, `deleted_at`) |
| `incidents_and_evidence` | `incident_categories` | Catálogo con umbral de confianza (`0..1`) y persistencia (`ms`) | Lógico (`is_active`, `deleted_at`) |
| `incidents_and_evidence` | `incidents` | Bitácora central con `alarm_active`, silenciado y revisión humana | Protegida (`RESTRICT` con `evidence`) |
| `incidents_and_evidence` | `evidence` | Evidencia forense privada (`image`, `video`, `audio`) | `RESTRICT` hacia `incidents` |
| `alerts_and_protocols` | `emergency_contacts` | Agenda de contactos (`police`, `medical_brigade`, `executive`, `guard`, `other`) | Lógico (`is_active`, `deleted_at`) |
| `alerts_and_protocols` | `notifications` | Historial de correos enviados (`sent`, `failed`) | `CASCADE` desde `incidents`, `SET NULL` desde contacto |
| `alerts_and_protocols` | `protocols` | Procedimientos operativos estándar por categoría | Lógico (`is_active`, `deleted_at`) |

### Los 10 Enums PostgreSQL
- `user_role`: `admin`, `operator`, `auditor`
- `user_status`: `active`, `inactive`
- `video_source_type`: `webcam`, `rtsp`
- `hardware_connection_type`: `serial`, `bluetooth`
- `connection_status`: `online`, `reconnecting`, `disconnected`
- `severity_level`: `low`, `medium`, `high`, `critical`
- `review_status`: `pending`, `confirmed`, `false_positive`, `system_test`
- `evidence_type`: `image`, `video`, `audio`
- `contact_type`: `police`, `medical_brigade`, `executive`, `guard`, `other`
- `notification_status`: `sent`, `failed`

### Semilla Inicial (`incident_categories`)
1. `PHYSICAL_ASSAULT` — *Agresión física* (`high`, umbral `0.75`, persistencia `1000 ms`)
2. `ARMED_ASSAULT` — *Agresión armada* (`critical`, umbral `0.75`, persistencia `500 ms`)
3. `WEAPON_DETECTED` — *Arma detectada* (`critical`, umbral `0.75`, persistencia `500 ms`)
4. `SUSPICIOUS_BEHAVIOR` — *Conducta sospechosa* (`medium`, umbral `0.80`, persistencia `2000 ms`)
5. `ACCIDENTAL_FALL` — *Caída accidental* (`medium`, umbral `0.75`, persistencia `2000 ms`)

### Vistas Estadísticas (`RF-23`)
- `v_incidents_by_hour`: Total de incidentes agrupados por hora (excluye `system_test`).
- `v_incidents_by_category`: Total por categoría y severidad (excluye `system_test`).
- `v_false_alarm_percentage`: Porcentaje de `false_positive` sobre incidentes `confirmed` + `false_positive`.

---

## 🚀 Instalación, Migraciones e Inicialización (Windows PowerShell)

### 1. Entorno Virtual y Dependencias
```powershell
.\venv\Scripts\Activate.ps1
pip install -r requirements.txt
```

### 2. Migraciones con Alembic
La migración inicial vigente es `f226974eced6` (`alembic/versions/f226974eced6_vigia_initial_schema.py`).
```powershell
# Verificar conexión a PostgreSQL
npm run db:test

# Aplicar migración Vigía (tablas, enums, categorías semilla y vistas)
npm run db:migrate

# Verificar revisión aplicada
.\venv\Scripts\alembic.exe current
```

### 3. Crear Administrador de Forma Interactiva Segura
No existen contraseñas predeterminadas públicas en el repositorio. Para crear el primer administrador (o adicionales) ingresando los datos de manera interactiva:
```powershell
npm run db:init
```
Para cambiar la contraseña de un administrador existente:
```powershell
npm run admin:passwd
```

### 4. Iniciar el Servidor
```powershell
# Desarrollo con recarga automática (http://localhost:8000 y /docs)
npm run start:dev

# Producción / estándar
npm run start
```

---

## 💾 Respaldo y Restauración en PostgreSQL 18

### Crear Respaldo Completo (`pg_dump`)
```powershell
npm run db:backup
```

### Restaurar un Respaldo (`psql`)
```powershell
npm run db:restore -- backups\sistema_violencia_db_backup_20261202_112632.sql
```

---

## 🌐 Endpoints Disponibles

| Grupo | Endpoints Principales | Roles |
|---|---|---|
| **Salud** | `GET /`, `GET /health`, `GET /health/ready` | Público |
| **Autenticación** | `POST /api/auth/login`, `POST /api/auth/refresh`, `POST /api/auth/logout`, `GET /api/auth/me`, `POST /api/auth/change-password` | Autenticados (Login público) |
| **Términos Legales** | `GET /api/terms/current`, `GET /api/terms`, `POST /api/terms`, `GET /api/terms/my-status`, `POST /api/terms/{id}/accept` | `admin` (publicar) / Autenticados |
| **Usuarios** | `GET /api/users`, `POST /api/users`, `GET /api/users/{id}`, `PUT /api/users/{id}`, `DELETE /api/users/{id}` | `admin` (CRUD) / `auditor` (lectura) |
| **Zonas** | `GET /api/zones`, `POST /api/zones`, `GET /api/zones/{id}`, `PUT /api/zones/{id}`, `DELETE /api/zones/{id}` | `admin` (CRUD) / Todos lectura |
| **Cámaras** | `GET/POST/PUT/DELETE /api/cameras`, `GET /api/cameras/{id}/status`, `POST /api/cameras/{id}/start|stop`, `GET /api/cameras/{id}/stream` | `admin` (CRUD) / `operator` (operación) |
| **Prueba MP4** | `POST /api/cameras/test-mp4/start`, `POST /api/cameras/test-mp4/stop`, `GET /api/cameras/test-mp4/stream` | `admin`, `operator` |
| **Sirenas Arduino** | `GET/POST/PUT/DELETE /api/sirens`, `POST /api/sirens/{id}/activate`, `POST /api/sirens/{id}/deactivate` | `admin` (CRUD) / `operator` (activar/apagar) |
| **IA y Métricas** | `GET /api/ai/status`, `GET /api/ai/models`, `POST /api/ai/analyze-image`, `POST /api/ai/analyze-video`, `POST /api/ai/cameras/{id}/enable|disable`, `GET /api/ai/metrics`, `POST /api/ai/evaluate` | Autenticados (`enable`/`disable`: `admin`, `operator`; `evaluate`: `admin`, `auditor`) |
| **Incidentes** | `GET /api/incidents`, `GET /api/incidents/{id}`, `POST /api/incidents/simulate`, `PATCH /api/incidents/{id}/silence`, `PATCH /api/incidents/{id}/review`, `GET /api/incidents/{id}/evidence` | Todos lectura / `admin`, `operator` (simular, silenciar, revisar) |
| **Evidencias** | `GET /api/evidence/{id}/download`, `POST /api/evidence/cleanup` | Autenticados (`cleanup`: `admin`) |
| **Contactos y Correos** | `GET/POST/PUT/DELETE /api/contacts`, `GET /api/notifications` | `admin` (CRUD) / Todos lectura |
| **Categorías y Protocolos** | `GET /api/categories`, `PUT /api/categories/{id}`, `GET/POST/PUT/DELETE /api/protocols` | `admin` (editar/crear) / Todos lectura |
| **Estadísticas** | `GET /api/stats/overview`, `GET /api/stats/by-hour`, `GET /api/stats/by-category`, `GET /api/stats/false-alarms` | Todos autenticados |
| **WebSockets** | `WS /ws/alerts?token=...`, `WS /ws/cameras/{id}?token=...` | JWT válido |

---

## 🧪 Pruebas Automatizadas

```powershell
npm run test
```
La suite verifica **55 casos automatizados** cubriendo:
- Integridad de las 12 tablas Vigía, 10 enums, claves foráneas y restricciones (`chk_cameras_fps`).
- Autenticación JWT con `email`, revocación persistente en logout y roles `admin`, `operator`, `auditor`.
- CRUD de zonas, cámaras, sirenas Arduino (adaptador Serial/Bluetooth), contactos, categorías, protocolos y términos legales.
- Flujo completo de incidentes, captura y descarga segura de evidencias, silenciado de alarmas, revisión humana y exclusión de `system_test` en vistas estadísticas.
- Pipeline YOLOv8n + MediaPipe Pose + detectores de caídas, inmovilidad, movimientos bruscos, gestos de auxilio y violencia + evaluación de precisión/recall.
- Canales WebSocket `/ws/alerts` y `/ws/cameras/{id}` autenticados por JWT.

---

## ⚠️ Limitaciones y Consideraciones

1. **Clasificación definitiva de violencia/armas**: `ViolenceDetector` incluye la interfaz `IViolenceActionModel` y heurística experimental; la detección validada con alta precisión de `PHYSICAL_ASSAULT`, `ARMED_ASSAULT` y `WEAPON_DETECTED` requiere integrar pesos entrenados específicos.
2. **Soporte MP4 vs enum `video_source_type`**: Para respetar estrictamente el enum (`webcam`, `rtsp`) del DBML, la reproducción de MP4 de prueba se ejecuta en memoria vía `/api/cameras/test-mp4/*` y `/api/ai/analyze-video` sin persistir `mp4` en la tabla `cameras`.
3. **Hardware externo y SMTP**: El envío de correos SMTP requiere configurar credenciales reales en `.env` (`EMAIL_NOTIFICATIONS_ENABLED=true`). Las sirenas Arduino operan con adaptador lógico seguro cuando no hay un puerto `COM` o `pyserial` conectado.
