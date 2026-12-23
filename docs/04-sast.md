# Check 4: análisis estático (SAST)

> Proyecto integrador DTickets, Aplicaciones Seguras (UTP). Equipo: Gilberto Cantoral, Roberto Torres y Vianeth Valdés.  
> Código revisado: commit `455d3cc` de `main`, 22/12/2026.

SonarQube Cloud encontró **un issue y ningún Security Hotspot** en `main`. Este documento registra su triage y tres hallazgos corregidos: uno de SonarQube y dos de pruebas dinámicas.

Proyecto analizado: [SonarQube Cloud, fork de Vianeth Valdés](https://sonarcloud.io/project/overview?id=vikysusany6-ux_proyecto-ReporteDTickets-Semestral-UTP-2026).

## 1. Resultado antes de corregir

| Medida | Resultado |
| --- | --- |
| Security | 0 issues, calificación A |
| Reliability | 1 issue de severidad media, calificación A |
| Maintainability | 0 issues, calificación A |
| Security Hotspots | 0 por revisar, 100 % revisado |
| Duplicación | 0,0 % |
| Quality Gate | Sin calcular: se actualiza con el próximo análisis |

![Resumen del análisis](evidencias/sonar-1-resumen-antes.jpg)

![Lista de issues](evidencias/sonar-3-issue-antes.jpg)

## 2. Triage

### SonarQube Cloud

| Hallazgo | Ubicación | Decisión | Justificación |
| --- | --- | --- | --- |
| Expresión regular con costo excesivo | [validators.js:11](https://github.com/Gilber777/proyecto-ReporteDTickets-Semestral-UTP-2026/blob/455d3cc5b05547c3d48d0e481ab504e4625fb283/src/utils/validators.js#L11) | Corregido (H-03) | Se quitó la ambigüedad del dominio |

![Código señalado por SonarQube](evidencias/sonar-4-codigo-antes.jpg)

### Security Hotspots

SonarQube Cloud no reportó ninguno. La plataforma avisa que el concepto está obsoleto y que esos hallazgos aparecen ahora como issues de seguridad o vulnerabilidades.

![Security Hotspots](evidencias/sonar-2-hotspots-antes.jpg)

### Revisión complementaria

También se ejecutó `eslint-plugin-sonarjs` 4.2.3, el plugin de reglas de SonarSource, con casi todas sus reglas activas. Marcó cuatro puntos más, todos en pruebas:

| Regla | Ubicación | Decisión | Justificación |
| --- | --- | --- | --- |
| S5332 HTTP sin cifrar | [tickets-rbac.test.js:315](https://github.com/Gilber777/proyecto-ReporteDTickets-Semestral-UTP-2026/blob/455d3cc5b05547c3d48d0e481ab504e4625fb283/tests/tickets-rbac.test.js#L315) | Seguro | La prueba envía `http://` a propósito y espera 403 |
| S2068 Contraseña en código | [database.test.js:158](https://github.com/Gilber777/proyecto-ReporteDTickets-Semestral-UTP-2026/blob/455d3cc5b05547c3d48d0e481ab504e4625fb283/tests/database.test.js#L158) | Seguro | Valor ficticio que comprueba la redacción |
| S2068 Contraseña en código | [logger-audit.test.js:45](https://github.com/Gilber777/proyecto-ReporteDTickets-Semestral-UTP-2026/blob/455d3cc5b05547c3d48d0e481ab504e4625fb283/tests/logger-audit.test.js#L45) | Seguro | Valor ficticio que comprueba la redacción |
| S2068 Contraseña en código | [logger-audit.test.js:122](https://github.com/Gilber777/proyecto-ReporteDTickets-Semestral-UTP-2026/blob/455d3cc5b05547c3d48d0e481ab504e4625fb283/tests/logger-audit.test.js#L122) | Seguro | Valor ficticio que comprueba la redacción |

## 3. Tres hallazgos corregidos

Cada corrección tiene una prueba en `tests/security-findings.test.js` que falla con el código original y pasa con el corregido.

| ID | Origen | Hallazgo | CWE | CVSS 3.1 | Antes | Después |
| --- | --- | --- | --- | --- | --- | --- |
| H-01 | Prueba dinámica | La bitácora crece con cada solicitud bloqueada | CWE-770 | 7.5 Alto | 1000 solicitudes: 1000 filas | 94 filas |
| H-02 | Prueba dinámica | Solicitudes malformadas tratadas como falla interna | CWE-755 | 5.3 Medio | Error 500 | Error 400 o 415 |
| H-03 | SonarQube Cloud | Expresión regular de correo con costo excesivo | CWE-1333 | 3.7 Bajo | 244 ms con 16 000 caracteres | Menos de 0,1 ms |

### H-01. Crecimiento de la bitácora

El límite cortaba la respuesta, pero antes guardaba un evento por cada rechazo. Un atacante sin cuenta podía llenar el disco.

Antes, en [rateLimiter.js:8-18](https://github.com/Gilber777/proyecto-ReporteDTickets-Semestral-UTP-2026/blob/455d3cc5b05547c3d48d0e481ab504e4625fb283/src/middleware/rateLimiter.js#L8-L18):

```javascript
recordAuditEvent(db, logger, { eventType, /* ... */ });
```

Después, solo se registra el primer bloqueo de cada ventana por IP:

```javascript
if (req.rateLimit.used === req.rateLimit.limit + 1) {
  recordAuditEvent(db, logger, { eventType, /* ... */ });
}
```

### H-02. Errores del cliente como error 500

El manejador solo reconocía dos errores de lectura del cuerpo. Una URL mal codificada o un `charset` inválido caían en 500 y llenaban el registro con errores graves falsos. No se filtraba información.

Antes, en [errorHandler.js:30-38](https://github.com/Gilber777/proyecto-ReporteDTickets-Semestral-UTP-2026/blob/455d3cc5b05547c3d48d0e481ab504e4625fb283/src/middleware/errorHandler.js#L30-L38), no había caso para los demás errores 4xx. Después:

```javascript
} else if (getClientErrorStatus(err) !== null) {
  statusCode = getClientErrorStatus(err);
  code = 'BAD_REQUEST';
  publicMessage = 'La solicitud no es válida.';
}
```

### H-03. Expresión regular de correo

La parte del dominio también aceptaba puntos, así que el motor probaba muchas divisiones posibles. El impacto era bajo porque el correo se limita a 254 caracteres antes de evaluarse.

```javascript
// Antes
const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
// Después
const EMAIL_PATTERN = /^[^\s@]+@[^\s@.]+(?:\.[^\s@.]+)+$/;
```

El mismo cambio corrige dos avisos menores del plugin que SonarQube Cloud no reportó: un ternario anidado (S3358) y caracteres duplicados en una expresión (S5869).

## 4. Análisis actualizado del repositorio canónico

Análisis ejecutado en **SonarQube Cloud** sobre el repositorio principal `Gilber777/proyecto-ReporteDTickets-Semestral-UTP-2026`, rama `main`, commit `4ba577fe`.

- **Método de análisis:** SonarQube Cloud Automatic Analysis.
- **Estado de la tarea de análisis:** `Success`.

| Medida | Resultado |
| --- | --- |
| Security | 0 issues abiertos, calificación A |
| Reliability | 0 issues abiertos, calificación A |
| Maintainability | 0 issues abiertos, calificación A |
| Security Hotspots | 0 |
| Duplicación global (*overall*) | 1,2 % |
| Quality Gate | **Not computed** (sin calcular) |

### Limitaciones del Quality Gate en este análisis

- El **Quality Gate** aparece como **`Not computed`**; **no** se declara aprobado (*Passed*).
- Las condiciones de duplicación y cobertura en *New Code* fueron ignoradas por SonarQube Cloud porque el código nuevo tenía **menos de 20 líneas**.
- La cobertura de pruebas (*coverage*) **no está disponible** con *Automatic Analysis* (requeriría ejecución basada en CI con reporte de cobertura).

## 5. Pendiente

- [ ] Evaluar un análisis con más de 20 líneas en *New Code* (o integración basada en CI con cobertura) para obtener un cálculo completo del Quality Gate.
- [ ] Capturas del dashboard actualizado del repositorio canónico.
