# Check 1: propuesta y modelo de amenazas

> Proyecto integrador DTickets, Aplicaciones Seguras (UTP). Equipo: Gilberto Cantoral, Roberto Torres y Vianeth Valdés.  
> Código revisado: commit `a7641fa` de `main`, 23/12/2026.

## 1. La aplicación.

**DTickets** es una aplicación web para reportar y atender solicitudes de soporte técnico. Los usuarios crean tickets y siguen su avance. Los administradores los atienden, cambian su estado y prioridad, y agregan observaciones.

| Rol | Puede | No puede |
| --- | --- | --- |
| Visitante | Registrarse e iniciar sesión | Ver tickets |
| Usuario (`user`) | Crear tickets y ver los propios | Ver los de otros, cambiar estado o prioridad |
| Administrador (`admin`) | Ver todos, cambiar estado y prioridad, agregar observaciones | Asignar el rol `admin` desde la aplicación |

**Datos que maneja:** nombre, correo, hash de la contraseña, tickets, observaciones, sesiones, IP y eventos de seguridad. Para el proyecto solo se usan datos ficticios.

> Esta matriz se documentó el 23/12/2026, con la aplicación ya construida. Refleja los controles que existen en el código, no un diseño previo.

## 2. Activos

| ID | Activo | Tipo | Criticidad | Por qué |
| --- | --- | --- | --- | --- |
| A1 | Contraseñas (hash bcrypt) | Credencial | Alta | Permiten suplantar usuarios |
| A2 | Sesiones y tokens CSRF | Credencial | Alta | Dan acceso sin contraseña |
| A3 | `SESSION_SECRET` y claves iniciales | Credencial | Alta | Con el secreto se falsifican cookies |
| A4 | Cuentas de administrador | Credencial | Alta | Ven y modifican todos los tickets |
| A5 | Tickets y observaciones | Dato | Media | Pueden describir fallas internas |
| A6 | Nombre y correo de usuarios | Dato personal | Media | Privacidad y phishing |
| A7 | Bitácora `audit_logs` | Dato | Alta | Es la evidencia ante un incidente |
| A8 | Aplicación y base SQLite | Componente | Alta | Sin ellas no hay servicio |
| A9 | Repositorio y pipeline | Componente | Alta | Un cambio malicioso llega a producción |
| A10 | Imagen en GHCR | Componente | Alta | Es lo que se ejecuta |

## 3. Diagrama de flujo de datos

![Diagrama de flujo de datos con sus fronteras de confianza](evidencias/dfd.png)

P2 también envía sus eventos a P4. Los filtros de P1 usan la sesión guardada en D2.

| Frontera | Qué separa | Qué se verifica al cruzarla |
| --- | --- | --- |
| FC1 | Internet y la aplicación | Nada de lo que llega es de confianza |
| FC2 | Internet y Render | HTTPS. El despliegue está previsto, aún no verificado |
| FC3 | El proxy y el contenedor | Cabeceras, límites, sesión, CSRF, origen y formato |
| FC4 | La aplicación y los datos | Consultas preparadas; rol y propiedad ya comprobados |
| FC5 | GitHub y producción | Secretos, pruebas, dependencias e imagen |

## 4. Matriz STRIDE

Son 20 amenazas, con tres o más por categoría.

| ID | Categoría | Dónde | Amenaza | Mitigación | Estado |
| --- | --- | --- | --- | --- | --- |
| S1 | Suplantación | P2 | Adivinar la contraseña de una cuenta con muchos intentos | 5 intentos cada 15 min por IP y bcrypt con costo 12: [rateLimiter.js:34-45](https://github.com/Gilber777/proyecto-ReporteDTickets-Semestral-UTP-2026/blob/a7641fa3e70d276e3473b85b7e348734a1e7ef72/src/middleware/rateLimiter.js#L34-L45) | Implementada. Un ataque desde muchas IP lo reduce |
| S2 | Suplantación | P2, D2 | Robar o fijar la cookie de sesión de otro | Cookie `HttpOnly`, `SameSite=Lax` y `Secure` en producción ([app.js:69-74](https://github.com/Gilber777/proyecto-ReporteDTickets-Semestral-UTP-2026/blob/a7641fa3e70d276e3473b85b7e348734a1e7ef72/src/app.js#L69-L74)); sesión nueva al entrar ([auth.controller.js:80-83](https://github.com/Gilber777/proyecto-ReporteDTickets-Semestral-UTP-2026/blob/a7641fa3e70d276e3473b85b7e348734a1e7ef72/src/modules/auth/auth.controller.js#L80-L83)) | Implementada |
| S3 | Suplantación | P1 | Enviar una acción a nombre del usuario desde otro sitio (CSRF) | Token comparado en tiempo constante ([csrf.js:19-31](https://github.com/Gilber777/proyecto-ReporteDTickets-Semestral-UTP-2026/blob/a7641fa3e70d276e3473b85b7e348734a1e7ef72/src/middleware/csrf.js#L19-L31)) y validación de origen en login y registro | Implementada |
| T1 | Manipulación | P3, D3 | Inyectar SQL en login, filtros o identificadores | Consultas preparadas y listas blancas: [validators.js:164-185](https://github.com/Gilber777/proyecto-ReporteDTickets-Semestral-UTP-2026/blob/a7641fa3e70d276e3473b85b7e348734a1e7ef72/src/utils/validators.js#L164-L185) | Implementada |
| T2 | Manipulación | P2, D1 | Registrarse con `role: admin` | El servidor ignora ese campo y asigna `user`: [auth.service.js:31-36](https://github.com/Gilber777/proyecto-ReporteDTickets-Semestral-UTP-2026/blob/a7641fa3e70d276e3473b85b7e348734a1e7ef72/src/modules/auth/auth.service.js#L31-L36) | Implementada |
| T3 | Manipulación | P5, D5 | Alterar una dependencia o una acción del pipeline | `package-lock.json`, acciones fijadas por SHA, `npm audit` y Dependabot: [ci-security.yml:17-30](https://github.com/Gilber777/proyecto-ReporteDTickets-Semestral-UTP-2026/blob/a7641fa3e70d276e3473b85b7e348734a1e7ef72/.github/workflows/ci-security.yml#L17-L30) | Implementada. La imagen no va firmada |
| R1 | Repudio | P3, D4 | Un administrador niega haber cambiado un ticket | Evento `TICKET_UPDATED` con usuario, IP y hora: [tickets.controller.js:86](https://github.com/Gilber777/proyecto-ReporteDTickets-Semestral-UTP-2026/blob/a7641fa3e70d276e3473b85b7e348734a1e7ef72/src/modules/tickets/tickets.controller.js#L86) | Implementada |
| R2 | Repudio | P2, D4 | Atacar una cuenta sin que se sepa cuál | Evento `AUTH_LOGIN_FAILED` con IP y hora: [auth.controller.js:98](https://github.com/Gilber777/proyecto-ReporteDTickets-Semestral-UTP-2026/blob/a7641fa3e70d276e3473b85b7e348734a1e7ef72/src/modules/auth/auth.controller.js#L98) | Parcial: no guarda qué cuenta fue atacada |
| R3 | Repudio | D4 | Borrar filas de la bitácora con acceso a la base | Cada evento sale también en el log de la aplicación | Parcial: falta enviar los logs a un sistema externo |
| I1 | Divulgación | P3, D3 | Cambiar el número de la URL para ver el ticket de otro | Propiedad verificada en el servidor: [tickets.service.js:26-29](https://github.com/Gilber777/proyecto-ReporteDTickets-Semestral-UTP-2026/blob/a7641fa3e70d276e3473b85b7e348734a1e7ef72/src/modules/tickets/tickets.service.js#L26-L29) | Implementada. 403 o 404 revela qué números existen |
| I2 | Divulgación | P2, D1 | Averiguar qué correos tienen cuenta | El login da el mismo mensaje y tarda lo mismo: [auth.service.js:53-55](https://github.com/Gilber777/proyecto-ReporteDTickets-Semestral-UTP-2026/blob/a7641fa3e70d276e3473b85b7e348734a1e7ef72/src/modules/auth/auth.service.js#L53-L55) | Parcial: el registro responde 409 si el correo existe |
| I3 | Divulgación | P4, D4 | Leer contraseñas o tokens en logs o errores | Redacción de secretos ([logger.js:10-11](https://github.com/Gilber777/proyecto-ReporteDTickets-Semestral-UTP-2026/blob/a7641fa3e70d276e3473b85b7e348734a1e7ef72/src/utils/logger.js#L10-L11)) y errores genéricos | Implementada |
| I4 | Divulgación | P3 | Guardar un script en un ticket para robar datos del administrador (XSS) | La interfaz no usa `innerHTML` y la CSP solo permite scripts propios: [securityHeaders.js:7-10](https://github.com/Gilber777/proyecto-ReporteDTickets-Semestral-UTP-2026/blob/a7641fa3e70d276e3473b85b7e348734a1e7ef72/src/middleware/securityHeaders.js#L7-L10) | Implementada |
| I5 | Divulgación | Repositorio | Subir una clave al repositorio | `.env` fuera de Git y Gitleaks en cada push y PR | Implementada |
| D1 | Denegación | P4, D4 | Llenar la bitácora y el disco sin tener cuenta | Solo se registra el primer bloqueo de cada ventana: [rateLimiter.js:10](https://github.com/Gilber777/proyecto-ReporteDTickets-Semestral-UTP-2026/blob/a7641fa3e70d276e3473b85b7e348734a1e7ef72/src/middleware/rateLimiter.js#L10) | Parcial: falta borrar o archivar eventos viejos |
| D2 | Denegación | P1 | Saturar la API con solicitudes grandes o repetidas | Cuerpo máximo de 16 KB ([app.js:61](https://github.com/Gilber777/proyecto-ReporteDTickets-Semestral-UTP-2026/blob/a7641fa3e70d276e3473b85b7e348734a1e7ef72/src/app.js#L61)) y 100 solicitudes cada 15 min por IP | Implementada |
| D3 | Denegación | D1 a D4 | Perder la base SQLite al reiniciar o redesplegar | Disco persistente o datos temporales, según [06-nube.md](06-nube.md) | Pendiente: el equipo debe decidir |
| E1 | Elevación | P3 | Un usuario llama a una ruta de administrador | Rol exigido en cada ruta: [tickets.routes.js:21-22](https://github.com/Gilber777/proyecto-ReporteDTickets-Semestral-UTP-2026/blob/a7641fa3e70d276e3473b85b7e348734a1e7ef72/src/modules/tickets/tickets.routes.js#L21-L22) | Implementada |
| E2 | Elevación | P2 | Seguir como administrador después de perder el rol | El rol se lee de la base en cada solicitud: [auth.js:60-66](https://github.com/Gilber777/proyecto-ReporteDTickets-Semestral-UTP-2026/blob/a7641fa3e70d276e3473b85b7e348734a1e7ef72/src/middleware/auth.js#L60-L66) | Implementada |
| E3 | Elevación | FC3 | Tomar control del servidor desde la aplicación | Contenedor con usuario `node`, sin npm ni npx, analizado con Trivy: [Dockerfile:47](https://github.com/Gilber777/proyecto-ReporteDTickets-Semestral-UTP-2026/blob/a7641fa3e70d276e3473b85b7e348734a1e7ef72/Dockerfile#L47) | Implementada |

## 5. Qué queda abierto

| Prioridad | Amenaza | Qué hacer |
| --- | --- | --- |
| 1 | D3 | Decidir entre disco persistente o datos temporales antes de desplegar |
| 2 | R2, S1 | Guardar qué cuenta fue atacada, agregar límite por cuenta y MFA para administradores |
| 3 | R3, D1 | Enviar los logs a un sistema externo y definir cuánto tiempo se guardan |
| 4 | I2 | Responder igual en el registro, exista o no el correo |
| 5 | T3 | Firmar la imagen y verificar la firma al desplegar |

Los puntajes CVSS de los riesgos principales están en [02-analisis-de-vulnerabilidades.md](02-analisis-de-vulnerabilidades.md).
