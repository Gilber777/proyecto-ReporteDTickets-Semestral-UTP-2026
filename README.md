# DTickets — Sistema de Gestión de Solicitudes de Soporte Técnico

Proyecto integrador de la materia **Aplicaciones Seguras**.

> **Estado actual:** Fase 0, Fase 1 y Fase 2 (base segura, SQLite, logger/auditoría, autenticación con `bcrypt`, sesiones persistentes en SQLite con cookies seguras, CSRF, `helmet`/CSP, `rate limiting`, RBAC y propiedad de tickets en servidor).
>
> El frontend estático, Dockerfile, pipeline CI/CD y despliegue en Render se implementarán en las siguientes fases.

## Requisitos

- **Node.js** `>= 22.0.0` (en Docker se utilizará `node:22-slim`).
- **npm** incluido con Node.js.

## Instalación

```bash
npm ci
```

## Configuración de variables de entorno

Copia `.env.example` a `.env` (nunca subas `.env` al repositorio):

```bash
cp .env.example .env
```

Completa al menos las contraseñas ficticias (mínimo 10 caracteres no vacíos) si deseas crear los usuarios de prueba al inicializar la base de datos:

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

## Endpoints disponibles

### Salud
- `GET /healthz` — estado del servicio y conexión SQLite (`200` / `503`).

### Autenticación (`/api/auth`)
- `POST /api/auth/register` — registro público (siempre asigna rol `user`, contraseña `bcrypt`, rate limit y verificación `Origin`/`Sec-Fetch-Site`).
- `POST /api/auth/login` — verificación de credenciales con mitigación de enumeración y *timing*, regeneración de ID de sesión y entrega de `csrfToken`.
- `GET /api/auth/me` — perfil autenticado actual y `csrfToken` (requiere sesión).
- `POST /api/auth/logout` — destrucción de sesión en SQLite y limpieza de cookie (requiere sesión y cabecera `X-CSRF-Token`).

### Tickets (`/api/tickets` — requieren sesión)
- `GET /api/tickets` — `user` ve solo sus tickets; `admin` ve todos (filtros opcionales `?status=` y `?priority=`).
- `GET /api/tickets/:id` — detalle y observaciones (`user` solo si es propietario; `403` auditable ante intento IDOR).
- `POST /api/tickets` — crea ticket asignando propietario desde sesión y estado inicial `open` (requiere `X-CSRF-Token`).
- `PATCH /api/tickets/:id` — actualiza `status` y/o `priority` (**solo `admin`**, requiere `X-CSRF-Token`).
- `POST /api/tickets/:id/observations` — agrega observación al historial (**solo `admin`**, requiere `X-CSRF-Token`).

## Controles de seguridad activos

- **Cookies y sesiones:** `dtickets.sid` persistida en SQLite (`sessions`), `HttpOnly`, `SameSite=Lax`, `Secure` y `trust proxy: 1` en producción, regeneración de sesión en login.
- **CSRF y origen cruzado:** `X-CSRF-Token` verificado con `crypto.timingSafeEqual` en operaciones autenticadas mutables; comprobación de `Origin` y `Sec-Fetch-Site` en login/registro.
- **Cabeceras HTTP:** `helmet` con CSP estricta (`default-src 'self'`, sin `unsafe-inline`), `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, HSTS en producción y `Cache-Control: no-store` en `/healthz` y `/api/*`.
- **Fuerza bruta:** `express-rate-limit` (login: 5/15 min, registro: 10/1 h, API: 100/15 min por IP) con registro en `audit_logs`.
- **RBAC y propiedad:** validación estricta en servidor consultando el rol vigente en SQLite en cada petición.
- **SQL Injection:** 100% *prepared statements* y validación por listas blancas.
- **Auditoría y errores:** logger JSON con redacción de secretos, respaldo en `stdout`/`stderr` si falla SQLite y respuestas públicas genéricas.

## Estructura actual

```text
src/
├── app.js                    # Express, Helmet/CSP, sesiones, rate limit y rutas
├── server.js                 # Arranque HTTP, init de BD, sessionStore y cierre controlado
├── config/
│   └── env.js                # Lectura y validación fail-fast de variables
├── db/
│   ├── database.js           # Conexión better-sqlite3, pragmas y schema
│   ├── init.js               # Script CLI para npm run db:init
│   ├── schema.sql            # Esquema: users, tickets, ticket_observations, sessions, audit_logs
│   └── seed.js               # Carga idempotente de datos ficticios
├── middleware/
│   ├── auth.js               # requireAuth (BD) y requireRole (RBAC)
│   ├── csrf.js               # X-CSRF-Token (timingSafeEqual) y requireSameOrigin
│   ├── errorHandler.js       # Manejo centralizado de errores (400/404/413/500)
│   ├── rateLimiter.js        # Rate limits de login, registro y API
│   └── securityHeaders.js    # Helmet/CSP y Cache-Control: no-store
├── modules/
│   ├── auth/                 # register, login, logout, me
│   └── tickets/              # CRUD acotado con ownership, RBAC y observaciones
├── session/
│   └── sqliteSessionStore.js # Store persistente sobre tabla sessions (ms Unix)
└── utils/
    ├── audit.js              # Registro estructurado en audit_logs + logger
    ├── errors.js             # Clase AppError operacional
    ├── logger.js             # Logger JSON con redacción de claves/cadenas sensibles
    └── validators.js         # Validación estricta y listas blancas
tests/
├── auth.test.js              # Registro, login, sesiones, Secure cookie, rate limit
├── config.test.js            # Validación de entorno
├── database.test.js          # Esquema, seed idempotente, auditoría y permisos
├── health.test.js            # /healthz y manejo seguro de errores
├── logger-audit.test.js      # Logger, redacción, BigInt y respaldo de auditoría
├── server.test.js            # Fallos de arranque, doble apagado y timeout
└── tickets-rbac.test.js      # Propiedad (IDOR), RBAC, CSRF, Origin, CSP y SQLi
```
