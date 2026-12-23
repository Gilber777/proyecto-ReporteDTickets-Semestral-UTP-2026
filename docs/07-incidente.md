# Check 7: monitoreo e informe de incidente

> Proyecto integrador DTickets, Aplicaciones Seguras (UTP). Equipo: Gilberto Cantoral, Roberto Torres y Vianeth Valdés.  
> Código revisado: commit `a7641fa` de `main`, 23/12/2026.

**Resumen.** Se simuló un ataque de fuerza bruta contra el login. El límite de intentos lo detuvo en el sexto intento, después de 1,3 segundos. No hubo acceso a ninguna cuenta.

> Fue un ejercicio contra una copia local de DTickets, con datos ficticios. No se probó un servicio publicado.

## 1. Datos del incidente

| Dato | Valor |
| --- | --- |
| Fecha | 23/12/2026, 17:24 hora de Panamá (22:24 UTC) |
| Tipo | Fuerza bruta contra el inicio de sesión (CWE-307) |
| Cuenta atacada | `admin@dtickets.local`, cuenta de prueba |
| Origen | `127.0.0.1` |
| Intentos | 25: 5 con respuesta 401 y 20 con 429 |
| Severidad | Baja: contenido por el control, sin acceso |

## 2. Línea de tiempo

Las horas son UTC, como aparecen en los logs.

| Hora | Qué pasó | Evidencia |
| --- | --- | --- |
| 22:24:56.715 | Empieza el ataque con contraseñas distintas | Respuesta 401 |
| 22:24:56.994 | Primer fallo registrado | `AUTH_LOGIN_FAILED` |
| 22:24:58.020 | Quinto fallo; se agota el límite | `AUTH_LOGIN_FAILED` |
| 22:24:58.050 | Sexto intento bloqueado | `AUTH_LOGIN_RATE_LIMITED` |
| 22:24:58.337 | Intento 25, también bloqueado | Respuesta 429 |
| Después | Se prueba la contraseña correcta desde la misma IP: también 429 | Respuesta 429 |
| Después | `/healthz` sigue respondiendo 200 | El servicio no se cayó |

![Respuestas a los intentos](evidencias/incidente-ataque.png)

## 3. Cómo se detectó

Se detectó revisando los logs: cinco `AUTH_LOGIN_FAILED` seguidos de la misma IP y un `AUTH_LOGIN_RATE_LIMITED`. **Todavía no hay una alerta automática para este tipo de ataque.** El workflow de monitoreo avisa si la aplicación se cae o pierde sus cabeceras, no si alguien prueba contraseñas.

## 4. Cómo se contuvo

El control actuó solo. Permite 5 intentos cada 15 minutos por IP ([rateLimiter.js:34-45](https://github.com/Gilber777/proyecto-ReporteDTickets-Semestral-UTP-2026/blob/a7641fa3e70d276e3473b85b7e348734a1e7ef72/src/middleware/rateLimiter.js#L34-L45)) y responde 429 con `Retry-After: 899`. Al bloquear antes de comparar la contraseña, el servidor tampoco gasta tiempo en bcrypt.

En un caso real, además habría que:

1. Confirmar que no exista un `AUTH_LOGIN_SUCCESS` de esa IP después del ataque.
2. Si lo hay, cerrar las sesiones de la cuenta y cambiar su contraseña.
3. Guardar una copia de los logs antes de reiniciar el servicio.

## 5. Evidencia en los logs

![Eventos de seguridad en el log](evidencias/incidente-logs.png)

- La tabla `audit_logs` guardó 6 eventos: 5 fallos y 1 bloqueo.
- Los 20 bloqueos dejaron una sola fila. Es la corrección H-01, que evita llenar el disco.
- No aparece ninguna de las contraseñas usadas.

La imagen se generó con las líneas reales del log, filtradas por `audit_event`.

## 6. Qué se mejoraría

| Prioridad | Problema visto | Mejora |
| --- | --- | --- |
| 1 | Nadie recibe aviso del ataque | Alerta por correo ante `AUTH_LOGIN_RATE_LIMITED` |
| 2 | El evento no dice qué cuenta fue atacada | Guardar el ID del usuario o un hash del correo |
| 3 | El límite es solo por IP | Sumar un límite por cuenta y MFA para administradores |
| 4 | El dueño de la cuenta queda bloqueado si comparte IP con el atacante | Limitar por la combinación de IP y cuenta |
| 5 | Los contadores están en memoria y se pierden al reiniciar | Guardarlos en un almacén compartido |

## 7. Monitoreo

El workflow [monitoreo.yml](../.github/workflows/monitoreo.yml) corre cada 30 minutos y también a mano. Falla si:

- `/health` no responde 200 o la base de datos no está disponible;
- falta alguna de estas cabeceras: CSP, HSTS, `X-Content-Type-Options`, `X-Frame-Options` o `Referrer-Policy`;
- `/api/tickets` responde sin pedir sesión.

Cuando falla, GitHub avisa por correo a quien editó por última vez el horario del workflow, si tiene activas las notificaciones de Actions.

**Estado:** los pasos se probaron en local con la aplicación encendida (pasan) y apagada (fallan). Falta la primera ejecución en GitHub, que necesita la URL pública en la variable `APP_URL`.
