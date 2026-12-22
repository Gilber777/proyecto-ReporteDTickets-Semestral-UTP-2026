# DTickets — Sistema de Gestión de Solicitudes de Soporte Técnico

Proyecto integrador de la materia **Aplicaciones Seguras**.

> **Estado actual:** Fase 0 y Fase 1 (base del proyecto, configuración validada, conexión e inicialización idempotente de SQLite, esquema, *seed* ficticio sin secretos en código, logger JSON con redacción de datos sensibles, auditoría, manejo centralizado de errores y endpoint `GET /healthz`).
>
> La autenticación, sesiones, módulos de tickets, frontend, Dockerfile y pipeline CI/CD se implementarán en las fases siguientes.

## Requisitos

- **Node.js** `>= 22.0.0` (en Docker se utilizará `node:22-slim`).
- **npm** incluido con Node.js.

## Instalación

```bash
npm install
```

*(En entornos reproducibles o CI utiliza `npm ci` una vez exista `package-lock.json`.)*

## Configuración de variables de entorno

Copia `.env.example` a `.env` (nunca subas `.env` al repositorio):

```bash
cp .env.example .env
```

Completa al menos las contraseñas ficticias (mínimo 10 caracteres) si deseas crear los usuarios de prueba al inicializar la base de datos:

- `SEED_ADMIN_PASSWORD`
- `SEED_USER_PASSWORD`

Para generar una `SESSION_SECRET` segura (obligatoria cuando `NODE_ENV=production`, mínimo 32 caracteres):

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('base64url'))"
```

## Comandos disponibles

- **Inicializar base de datos y datos ficticios (idempotente):**
  ```bash
  npm run db:init
  ```
- **Ejecutar en modo desarrollo (recarga automática + lectura de `.env`):**
  ```bash
  npm run dev
  ```
- **Ejecutar en modo estándar (variables provistas por el entorno):**
  ```bash
  npm start
  ```
- **Ejecutar pruebas automatizadas (`node:test` + `supertest`):**
  ```bash
  npm test
  ```

## Verificación rápida

Con el servidor encendido (por defecto en `http://localhost:3000`):

```bash
curl http://localhost:3000/healthz
```

Respuesta esperada (`200 OK`):

```json
{
  "status": "ok",
  "database": "up",
  "timestamp": "2026-01-01T00:00:00.000Z"
}
```

## Estructura actual

```text
src/
├── app.js                    # Configuración de Express, /healthz y errores
├── server.js                 # Arranque HTTP, init de BD y cierre controlado
├── config/
│   └── env.js                # Lectura y validación fail-fast de variables
├── db/
│   ├── database.js           # Conexión better-sqlite3, pragmas y schema
│   ├── init.js               # Script CLI para npm run db:init
│   ├── schema.sql            # Esquema: users, tickets, ticket_observations, sessions, audit_logs
│   └── seed.js               # Carga idempotente de datos ficticios
├── middleware/
│   └── errorHandler.js       # Manejo centralizado de errores (400/404/413/500)
└── utils/
    ├── audit.js              # Registro estructurado en audit_logs + logger
    ├── errors.js             # Clase AppError operacional
    └── logger.js             # Logger JSON con redacción de claves sensibles
tests/
├── config.test.js            # Pruebas de validación de entorno
├── database.test.js          # Pruebas de esquema, seed idempotente, auditoría y logger
└── health.test.js            # Pruebas de /healthz y manejo seguro de errores
```
