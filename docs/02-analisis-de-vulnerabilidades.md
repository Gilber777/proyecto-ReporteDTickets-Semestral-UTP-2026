# Check 2: análisis de vulnerabilidades

> Proyecto integrador DTickets, Aplicaciones Seguras (UTP). Equipo: Gilberto Cantoral, Roberto Torres y Vianeth Valdés.  
> Código revisado: commit `455d3cc` de `main`, 22/12/2026.

DTickets resiste inyección SQL, acceso a tickets ajenos, CSRF y fuerza bruta básica. El riesgo abierto más importante era el llenado de la bitácora sin autenticarse (R3), que se corrige primero.

## 1. Revisión OWASP Top 10:2025

| Categoría | ¿Aplica? Cómo podría explotarse | Control que la previene | Estado |
| --- | --- | --- | --- |
| A01 Control de acceso | Sí. Cambiar el número en `/api/tickets/1` para ver el ticket de otro | Propiedad y rol verificados en el servidor | Controlado. Queda un detalle: 403 o 404 revela qué números existen |
| A02 Configuración insegura | Sí. Aprovechar cabeceras ausentes o un secreto débil | Helmet, CSP, `x-powered-by` oculto; sin `SESSION_SECRET` no arranca en producción | Parcial hasta revisar el despliegue |
| A03 Cadena de suministro | Sí. Paquete npm vulnerable o malicioso | `package-lock.json` y `npm audit` sin vulnerabilidades. La rama `devops/pipeline-seguro` agrega Dependabot, Gitleaks y Trivy | Parcial: faltan SBOM y Actions fijadas por SHA |
| A04 Fallas criptográficas | Sí. Robar contraseñas o cookies | bcrypt con costo 12, tokens con `crypto.randomBytes`, HSTS y cookie `Secure` en producción | Controlado. SQLite no va cifrada por la aplicación |
| A05 Inyección | Sí. Enviar `' OR '1'='1` en correo o filtros | Consultas preparadas y listas blancas | Controlado en la API. Las pantallas deberán escapar los textos para evitar XSS |
| A06 Diseño inseguro | Sí. Repetir solicitudes hasta llenar la bitácora | Límites por IP y cuerpo máximo de 16 KB | Corregido en H-01. Los contadores se pierden al reiniciar |
| A07 Autenticación | Sí. Probar contraseñas de forma automática | 5 intentos por 15 minutos, sesión regenerada y mismo mensaje exista o no el correo | Parcial: sin MFA; el registro responde 409 si el correo existe |
| A08 Integridad | Sí. Enviar `role: admin` al registrarse | El servidor ignora ese campo; hashes de integridad en el lockfile | Parcial hasta firmar o verificar la imagen |
| A09 Registro y alertas | Sí. Atacar sin que nadie lo note | Tabla `audit_logs` con secretos redactados | Parcial: faltan alertas y retención |
| A10 Condiciones excepcionales | Sí. Enviar solicitudes malformadas para provocar errores 500 | Manejador central con mensajes genéricos | Corregido en H-02 |

## 2. Riesgos con CWE, CVSS y prioridad

El CVSS 3.1 base mide el daño **si el control no existiera**. El riesgo residual es lo que queda con el control activo.

| ID | Riesgo | OWASP | CWE | CVSS 3.1 y vector | Residual | Prioridad |
| --- | --- | --- | --- | --- | --- | --- |
| R1 | Inyección SQL en login, filtros e identificadores | A05 | CWE-89 | **9.8 Crítico** `CVSS:3.1/AV:N/AC:L/PR:N/UI:N/S:U/C:H/I:H/A:H` | Bajo | 3 |
| R2 | Leer o modificar tickets de otro usuario | A01 | CWE-639, CWE-862 | **8.1 Alto** `CVSS:3.1/AV:N/AC:L/PR:L/UI:N/S:U/C:H/I:H/A:N` | Bajo | 4 |
| R3 | Llenar la bitácora y el disco sin autenticarse | A06 | CWE-770 | **7.5 Alto** `CVSS:3.1/AV:N/AC:L/PR:N/UI:N/S:U/C:N/I:N/A:H` | Medio | 1 |
| R4 | Fuerza bruta contra el login | A07 | CWE-307 | **7.4 Alto** `CVSS:3.1/AV:N/AC:H/PR:N/UI:N/S:U/C:H/I:H/A:N` | Medio | 2 |
| R5 | Acciones forzadas desde otro sitio (CSRF) | A01 | CWE-352 | **6.5 Medio** `CVSS:3.1/AV:N/AC:L/PR:N/UI:R/S:U/C:N/I:H/A:N` | Bajo | 5 |

CWE-770 no está en la lista oficial de A06. Se ubica ahí porque esa categoría incluye CWE-799, control deficiente de la frecuencia de interacción.

## 3. Qué se corrige primero y por qué

1. **R3** va primero: era el único explotable, sin cuenta y con un script simple.
2. **R4** sigue: el límite funciona por IP, pero un ataque desde muchas IP lo reduce. Se propone límite por cuenta y MFA.
3. **R1, R2 y R5** ya tienen control probado. Se mantienen con pruebas automáticas en cada cambio.

## 4. Pruebas realizadas

Se hicieron únicamente contra una copia local de DTickets, con datos ficticios.

| Prueba | Resultado |
| --- | --- |
| Usuario B lee o modifica el ticket de A | 403 |
| Inyección SQL en el filtro `status` | 400 |
| Inyección SQL en el login | 401 |
| Crear un ticket sin token CSRF | 403 `CSRF_INVALID` |
| Siete intentos de login seguidos | Los intentos 6 y 7 devuelven 429 |
| Tiempo del login con correo existente e inexistente | 219 ms y 216 ms de mediana: no revela usuarios |
| 1000 solicitudes anónimas | 1000 filas en la bitácora; 94 después de H-01 |

Las correcciones H-01, H-02 y H-03 están en [04-sast.md](04-sast.md).

## Fuentes

- [OWASP Top 10:2025, A01](https://top10.owasp.org/2025/A01_2025-Broken_Access_Control/)
- [OWASP Top 10:2025, A06](https://top10.owasp.org/2025/A06_2025-Insecure_Design/)
- [OWASP Top 10:2025, A10](https://top10.owasp.org/2025/A10_2025-Mishandling_of_Exceptional_Conditions/)
