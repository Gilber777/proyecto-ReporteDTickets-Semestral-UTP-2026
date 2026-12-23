# Uso de inteligencia artificial

> Proyecto integrador DTickets, Aplicaciones Seguras (UTP). Equipo: Gilberto Cantoral, Roberto Torres y Vianeth Valdés.

Declaramos las herramientas de IA que usamos, para qué, y qué hubo que corregir. El equipo responde por todo el contenido del repositorio.

## 1. Herramientas

| Herramienta | Quién | Para qué |
| --- | --- | --- |
| Claude (Anthropic) | Vianeth Valdés | Análisis OWASP con CWE y CVSS, documentos de los checks 1, 2, 3, 4, 6 y 7, correcciones H-01 a H-03 con sus pruebas, análisis en SonarQube Cloud, simulación del incidente, workflow de monitoreo y redacción del informe |
| Antigravity (Google) | [COMPLETAR: quién] | [COMPLETAR: qué partes del código o del pipeline] |

## 2. Prompts representativos

Se copian como se escribieron.

**Prompt 1. Nuevo análisis estático (Claude, 23/12/2026)**

> exacto hay que hacer otro escaneo en sonarqube del main hazlo porfavor

**Prompt 2. Auditoría de solo lectura, preparada por Gilberto (Claude, 23/12/2026, extracto)**

> No modifiques ningún archivo. No marques hallazgos como Accepted o False Positive. No cambies configuraciones del Quality Gate. No hagas commits ni PR.

**Prompt 3. Verificación después del PR #10 (Claude, 23/12/2026, extracto)**

> Verifica específicamente: 1. Que hayan desaparecido las 7 incidencias de Reliability relacionadas con promesas sin gestionar. 2. El estado actual del Quality Gate. 3. Las condiciones fallidas de New Code.

**Prompt 4. Antigravity**

> [COMPLETAR: un prompt real]

## 3. Qué hubo que corregir

| Qué generó la IA | Qué estaba mal | Cómo se corrigió |
| --- | --- | --- |
| Presentó los tres hallazgos (H-01 a H-03) como si vinieran de SonarQube | SonarQube reportó solo uno; los otros dos salieron de pruebas dinámicas | Se contrastó con el panel y [04-sast.md](docs/04-sast.md) ahora indica el origen de cada uno |
| Afirmó que 7 llamadas de la interfaz no manejaban errores | Al leer el código, cada función ya tenía su `try/catch` | Se corrigió la auditoría. El PR #10 solo marcó las promesas con `void` |
| Dio por actualizado el fork antes de analizarlo | El primer intento de sincronizar no se aplicó | Se comparó el commit con Git antes de aceptar el resultado |
| [COMPLETAR: Antigravity] | [COMPLETAR] | [COMPLETAR] |

## 4. Cómo se revisó

- Las correcciones H-01 a H-03 tienen pruebas que fallan con el código original y pasan con el corregido.
- `npm audit` no reporta vulnerabilidades en las dependencias.
- El pipeline aplica a este código los mismos controles que al resto.
- En los prompts no se pegaron contraseñas, tokens ni archivos `.env`. [COMPLETAR: confirmar los tres]

## 5. Lecciones

1. La IA puede afirmar algo con seguridad y equivocarse. Hay que pedirle la línea de código o la captura que lo respalda.
2. Decirle qué no debe tocar evita cambios no pedidos, como en el prompt 2.
3. Sirve para encontrar y explicar riesgos. Decidir cuáles se corrigen o se aceptan le toca al equipo.
