# DTickets — Sistema de Gestión de Solicitudes de Soporte Técnico

Proyecto integrador de la materia **Aplicaciones Seguras** (UTP).

> **Estado actual:** Fase 0, Fase 1, Fase 2, Fase 3 y Fase 4 DevSecOps (base segura, SQLite, logger/auditoría, autenticación con `bcrypt`, sesiones persistentes en SQLite, CSRF, `helmet`/CSP, `rate limiting`, RBAC, propiedad de tickets, **interfaz web responsive completa**, Dockerfile endurecido, pipeline CI/CD con GitHub Actions, Gitleaks, `npm audit`, Dependabot, Trivy, SBOM CycloneDX y publicación en GHCR).
>
> La integración de SonarQube Cloud en GitHub Actions (análisis previo documentado en `docs/04-sast.md`) y el despliegue en Render (`docs/06-nube.md`) siguen pendientes.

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

Completa las contraseñas ficticias (mínimo 10 caracteres no vacíos y máximo 72 bytes UTF-8) si deseas crear los usuarios de prueba al inicializar la base de datos:

- `SEED_ADMIN_PASSWORD` (`admin@dtickets.local`, rol `admin`)
- `SEED_USER_PASSWORD` (`usuario@dtickets.local`, rol `user`)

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

Una vez iniciado el servidor, abre `http://localhost:3000`.

## Roles del sistema

- **Usuario (`user`):** se registra, inicia sesión, crea tickets y consulta **exclusivamente** sus propios tickets y las observaciones técnicas asociadas.
- **Administrador / técnico (`admin`):** consulta estadísticas globales y todos los tickets, busca y filtra solicitudes, cambia estado y prioridad, y registra observaciones en el historial.

## Arquitectura de la interfaz (`public/`)

La interfaz es un conjunto de páginas HTML estáticas servidas por Express (`dotfiles: 'deny'`) con CSS y JavaScript separados, **sin** código inline y **sin** dependencias externas ni CDNs:

- `GET /` (`index.html` + `js/index.js`) — redirige según sesión activa (`/admin.html`, `/dashboard.html` o `/login.html`).
- `GET /login.html` (`js/auth.js`) — inicio de sesión con validación de formulario y mensajes comprensibles.
- `GET /register.html` (`js/auth.js`) — registro con validación de contraseña (10 chars–72 bytes, mayúscula, minúscula y número).
- `GET /dashboard.html` (`js/dashboard.js`) — panel de usuario: resumen KPI, filtros/búsqueda, listado propio, detalle con observaciones y creación de tickets.
- `GET /admin.html` (`js/admin.js`) — panel administrativo: estadísticas globales del servidor, búsqueda/filtros, detalle con solicitante, cambio de estado/prioridad y registro de observaciones.
- `js/api.js` — cliente `fetch` (`credentials: 'same-origin'`), token CSRF mantenido **solo en memoria JS** y helpers seguros de DOM (`textContent`).
- `css/styles.css` — diseño responsive, accesible y consistente.

## API disponible

### Salud
- `GET /healthz` — estado del servicio y conexión SQLite (`200` / `503`).

### Autenticación (`/api/auth`)
- `POST /api/auth/register` — registro público (siempre rol `user`, `bcrypt`, límite 72 bytes UTF-8, rate limit y verificación `Origin`/`Sec-Fetch-Site`).
- `POST /api/auth/login` — verificación sin enumeración, regeneración de sesión y entrega de `csrfToken`.
- `GET /api/auth/me` — perfil autenticado vigente y `csrfToken` (requiere sesión).
- `POST /api/auth/logout` — destrucción de sesión en SQLite y limpieza de cookie (requiere sesión y `X-CSRF-Token`).

### Tickets (`/api/tickets` — requieren sesión)
- `GET /api/tickets/stats` — estadísticas globales por estado y prioridad (**solo `admin`**).
- `GET /api/tickets` — `user` ve solo sus tickets; `admin` ve todos (filtros opcionales `?status=` y `?priority=`).
- `GET /api/tickets/:id` — detalle y observaciones (`user` solo si es propietario; `403` auditable ante intento IDOR).
- `POST /api/tickets` — crea ticket con propietario de sesión y estado inicial `open` (requiere `X-CSRF-Token`).
- `PATCH /api/tickets/:id` — actualiza `status` y/o `priority` (**solo `admin`**, requiere `X-CSRF-Token`).
- `POST /api/tickets/:id/observations` — agrega observación al historial (**solo `admin`**, requiere `X-CSRF-Token`).

## Consideraciones de seguridad

- **Autoridad en el servidor:** ocultar botones o redirigir páginas en el navegador es solo UX; toda autenticación, RBAC y propiedad de tickets se valida en cada endpoint del backend.
- **Prevención XSS y CSP estricta:** `helmet` aplica `default-src 'self'` sin `unsafe-inline`. El frontend no usa `innerHTML`, `outerHTML`, `insertAdjacentHTML`, `document.write` ni scripts/estilos inline; todo dato dinámico se renderiza con `textContent`.
- **Sesiones y CSRF:** cookie `dtickets.sid` (`HttpOnly`, `SameSite=Lax`, `Secure` en producción detrás de `trust proxy: 1`), persistida en SQLite. Ni contraseñas ni IDs de sesión se guardan en `localStorage`/`sessionStorage`. El token CSRF vive en memoria JS y se valida con `crypto.timingSafeEqual` en operaciones autenticadas mutables.
- **Origen cruzado:** `requireSameOrigin` valida `Sec-Fetch-Site`, `Host` y protocolo (`https:` cuando `req.secure` es `true`).
- **Fuerza bruta y SQL Injection:** `express-rate-limit` (login 5/15 min, registro 10/1 h, API 100/15 min por IP), *prepared statements* en el 100% de las consultas y listas blancas en validadores.
- **Auditoría y errores:** logger JSON con redacción de datos sensibles, respaldo si falla SQLite y respuestas públicas genéricas.

## Estructura del proyecto

```text
public/
├── index.html, login.html, register.html, dashboard.html, admin.html
├── css/styles.css
└── js/{api,index,auth,dashboard,admin}.js
src/
├── app.js                    # Express, Helmet/CSP, sesiones, rate limit, API y estáticos
├── server.js                 # Arranque HTTP, init de BD, sessionStore y cierre controlado
├── config/env.js             # Validación fail-fast de variables de entorno
├── db/{database,init,seed}.js & schema.sql
├── middleware/{auth,csrf,errorHandler,rateLimiter,securityHeaders}.js
├── modules/{auth,tickets}/   # Rutas, controladores, servicios y repositorios
├── session/sqliteSessionStore.js
└── utils/{audit,errors,logger,validators}.js
tests/
├── auth.test.js              # Registro, login, sesiones, bcrypt 72 bytes, B2/B6, rate limit
├── config.test.js            # Validación de entorno
├── database.test.js          # Esquema, seed idempotente, auditoría y permisos
├── health.test.js            # /healthz y manejo seguro de errores
├── logger-audit.test.js      # Logger, redacción, BigInt y respaldo de auditoría
├── server.test.js            # Fallos de arranque, doble apagado y timeout
├── tickets-rbac.test.js      # Propiedad (IDOR), RBAC, CSRF, Origin/protocolo, CSP y SQLi
└── ui.test.js                # Recursos estáticos, CSP, escaneo anti-XSS, stats e integración
```
