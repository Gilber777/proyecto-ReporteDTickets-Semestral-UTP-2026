# Check 3: controles de seguridad

> Proyecto integrador DTickets, Aplicaciones Seguras (UTP). Equipo: Gilberto Cantoral, Roberto Torres y Vianeth Valdés.  
> Código revisado: commit `455d3cc` de `main`, 22/12/2026.

Cada control enlaza a las líneas exactas del código que lo implementan.

| Control | Código | Prueba |
| --- | --- | --- |
| Contraseñas con bcrypt, costo 12 | [auth.service.js:28](https://github.com/Gilber777/proyecto-ReporteDTickets-Semestral-UTP-2026/blob/455d3cc5b05547c3d48d0e481ab504e4625fb283/src/modules/auth/auth.service.js#L28), [env.js:64](https://github.com/Gilber777/proyecto-ReporteDTickets-Semestral-UTP-2026/blob/455d3cc5b05547c3d48d0e481ab504e4625fb283/src/config/env.js#L64) | `auth.test.js` |
| Contraseña de 10 caracteres a 72 bytes, con mayúscula, minúscula y número | [validators.js:52-73](https://github.com/Gilber777/proyecto-ReporteDTickets-Semestral-UTP-2026/blob/455d3cc5b05547c3d48d0e481ab504e4625fb283/src/utils/validators.js#L52-L73), [validators.js:80-88](https://github.com/Gilber777/proyecto-ReporteDTickets-Semestral-UTP-2026/blob/455d3cc5b05547c3d48d0e481ab504e4625fb283/src/utils/validators.js#L80-L88) | `auth.test.js` |
| Cookie `HttpOnly`, `SameSite=Lax` y `Secure` en producción | [app.js:62-80](https://github.com/Gilber777/proyecto-ReporteDTickets-Semestral-UTP-2026/blob/455d3cc5b05547c3d48d0e481ab504e4625fb283/src/app.js#L62-L80) | `auth.test.js` |
| ID de sesión nuevo al entrar | [auth.controller.js:79-83](https://github.com/Gilber777/proyecto-ReporteDTickets-Semestral-UTP-2026/blob/455d3cc5b05547c3d48d0e481ab504e4625fb283/src/modules/auth/auth.controller.js#L79-L83) | `auth.test.js` |
| Cierre de sesión real: se destruye en el servidor | [auth.controller.js:109-128](https://github.com/Gilber777/proyecto-ReporteDTickets-Semestral-UTP-2026/blob/455d3cc5b05547c3d48d0e481ab504e4625fb283/src/modules/auth/auth.controller.js#L109-L128) | Prueba manual: la cookie anterior deja de servir |
| Rol leído de la base en cada solicitud | [auth.js:60-66](https://github.com/Gilber777/proyecto-ReporteDTickets-Semestral-UTP-2026/blob/455d3cc5b05547c3d48d0e481ab504e4625fb283/src/middleware/auth.js#L60-L66) | `tickets-rbac.test.js` |
| Control por rol | [auth.js:71-109](https://github.com/Gilber777/proyecto-ReporteDTickets-Semestral-UTP-2026/blob/455d3cc5b05547c3d48d0e481ab504e4625fb283/src/middleware/auth.js#L71-L109), [tickets.routes.js:20-21](https://github.com/Gilber777/proyecto-ReporteDTickets-Semestral-UTP-2026/blob/455d3cc5b05547c3d48d0e481ab504e4625fb283/src/modules/tickets/tickets.routes.js#L20-L21) | `tickets-rbac.test.js` |
| Control por objeto: solo el dueño o el administrador | [tickets.service.js:22-27](https://github.com/Gilber777/proyecto-ReporteDTickets-Semestral-UTP-2026/blob/455d3cc5b05547c3d48d0e481ab504e4625fb283/src/modules/tickets/tickets.service.js#L22-L27) | `tickets-rbac.test.js` |
| El registro público siempre crea el rol `user` | [auth.service.js:31-37](https://github.com/Gilber777/proyecto-ReporteDTickets-Semestral-UTP-2026/blob/455d3cc5b05547c3d48d0e481ab504e4625fb283/src/modules/auth/auth.service.js#L31-L37), [validators.js:90-91](https://github.com/Gilber777/proyecto-ReporteDTickets-Semestral-UTP-2026/blob/455d3cc5b05547c3d48d0e481ab504e4625fb283/src/utils/validators.js#L90-L91) | `auth.test.js` |
| Consultas parametrizadas | [auth.repository.js:4-19](https://github.com/Gilber777/proyecto-ReporteDTickets-Semestral-UTP-2026/blob/455d3cc5b05547c3d48d0e481ab504e4625fb283/src/modules/auth/auth.repository.js#L4-L19), [tickets.repository.js:19-34](https://github.com/Gilber777/proyecto-ReporteDTickets-Semestral-UTP-2026/blob/455d3cc5b05547c3d48d0e481ab504e4625fb283/src/modules/tickets/tickets.repository.js#L19-L34) | `tickets-rbac.test.js` |
| Validación de entradas con listas blancas | [validators.js:112-188](https://github.com/Gilber777/proyecto-ReporteDTickets-Semestral-UTP-2026/blob/455d3cc5b05547c3d48d0e481ab504e4625fb283/src/utils/validators.js#L112-L188) | `tickets-rbac.test.js` |
| Token CSRF comparado en tiempo constante | [csrf.js:19-61](https://github.com/Gilber777/proyecto-ReporteDTickets-Semestral-UTP-2026/blob/455d3cc5b05547c3d48d0e481ab504e4625fb283/src/middleware/csrf.js#L19-L61) | `tickets-rbac.test.js` |
| Validación de origen en login y registro | [csrf.js:63-129](https://github.com/Gilber777/proyecto-ReporteDTickets-Semestral-UTP-2026/blob/455d3cc5b05547c3d48d0e481ab504e4625fb283/src/middleware/csrf.js#L63-L129) | `tickets-rbac.test.js` |
| Límite de login: 5 intentos por 15 minutos | [rateLimiter.js:30-41](https://github.com/Gilber777/proyecto-ReporteDTickets-Semestral-UTP-2026/blob/455d3cc5b05547c3d48d0e481ab504e4625fb283/src/middleware/rateLimiter.js#L30-L41), [auth.routes.js:19](https://github.com/Gilber777/proyecto-ReporteDTickets-Semestral-UTP-2026/blob/455d3cc5b05547c3d48d0e481ab504e4625fb283/src/modules/auth/auth.routes.js#L19) | `auth.test.js` |
| Login que no revela si el correo existe | [auth.service.js:52-60](https://github.com/Gilber777/proyecto-ReporteDTickets-Semestral-UTP-2026/blob/455d3cc5b05547c3d48d0e481ab504e4625fb283/src/modules/auth/auth.service.js#L52-L60) | Medición de tiempos del check 2 |
| Errores sin detalles internos | [errorHandler.js:15-59](https://github.com/Gilber777/proyecto-ReporteDTickets-Semestral-UTP-2026/blob/455d3cc5b05547c3d48d0e481ab504e4625fb283/src/middleware/errorHandler.js#L15-L59) | `health.test.js` |
| Secretos solo en variables de entorno, validados al arrancar | [env.js:71-85](https://github.com/Gilber777/proyecto-ReporteDTickets-Semestral-UTP-2026/blob/455d3cc5b05547c3d48d0e481ab504e4625fb283/src/config/env.js#L71-L85) | `config.test.js` |
| Cabeceras de seguridad y CSP | [securityHeaders.js:5-27](https://github.com/Gilber777/proyecto-ReporteDTickets-Semestral-UTP-2026/blob/455d3cc5b05547c3d48d0e481ab504e4625fb283/src/middleware/securityHeaders.js#L5-L27) | `tickets-rbac.test.js` |
| Bitácora con secretos redactados | [audit.js:40-105](https://github.com/Gilber777/proyecto-ReporteDTickets-Semestral-UTP-2026/blob/455d3cc5b05547c3d48d0e481ab504e4625fb283/src/utils/audit.js#L40-L105), [logger.js:10-34](https://github.com/Gilber777/proyecto-ReporteDTickets-Semestral-UTP-2026/blob/455d3cc5b05547c3d48d0e481ab504e4625fb283/src/utils/logger.js#L10-L34) | `logger-audit.test.js` |

Las pruebas están en la carpeta [`tests/`](../tests) y se ejecutan con `npm test`.

## Riesgos que quedan abiertos

- No hay segundo factor (MFA) ni recuperación de contraseña.
- Los contadores de intentos viven en memoria y se reinician con la aplicación.
- El registro responde 409 si el correo ya existe, lo que permite saber que está registrado.
