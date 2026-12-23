# Check 6: responsabilidad compartida en la nube

> Proyecto integrador DTickets, Aplicaciones Seguras (UTP). Equipo: Gilberto Cantoral, Roberto Torres y Vianeth Valdés.  
> Código revisado: commit `455d3cc` de `main`, 22/12/2026.

Render protege la plataforma. El equipo responde por el código, la imagen, los secretos, los accesos y los datos.

## Matriz de responsabilidad compartida

| Área | Qué asegura Render | Qué asegura el equipo | Estado en DTickets |
| --- | --- | --- | --- |
| Sistema operativo | Parchea los servidores | Actualiza la imagen base del contenedor | Dockerfile en la rama `devops/pipeline-seguro` |
| Red | Protege la infraestructura y la red interna | Límite de solicitudes y validación de origen | Implementado |
| TLS | Termina HTTPS en su proxy | Cookie `Secure`, HSTS y `trust proxy` | Implementado |
| Imagen | Ejecuta la imagen que recibe | Construye sin root y escanea con Trivy | En la rama `devops/pipeline-seguro` |
| Código | No interviene | Desarrollo seguro, pruebas y SAST | Checks 3 y 4 |
| Datos | Mantiene el almacenamiento | Clasifica, respalda y elimina; solo datos ficticios | Sin respaldo |
| Identidades | Ofrece la gestión de cuentas | Accesos mínimos y MFA en Render y GitHub; roles en la aplicación | Roles implementados; MFA por confirmar |
| Secretos | Guarda las variables de entorno | Genera, limita y rota `SESSION_SECRET` y las claves iniciales | `.env` fuera de Git; rotación por definir |
| Incidentes | Compartido: plataforma | Compartido: aplicación y `audit_logs` | Bitácora lista; alertas pendientes |
| Continuidad | Informa el estado del servicio | Tiene su propio plan de recuperación | Por definir |

## Riesgo de los datos en el plan gratuito

Los servicios gratuitos de Render pierden los archivos locales al redesplegar, reiniciar o suspenderse, incluidas las bases SQLite. DTickets guarda ahí usuarios, tickets, sesiones y bitácora.

Hay dos opciones: un disco persistente, que requiere un servicio de pago, o aceptar datos temporales para la demostración. La decisión del equipo está pendiente.

## Configuración para el despliegue

- [ ] `NODE_ENV=production`: activa HSTS, cookie `Secure` y la validación del secreto
- [ ] `SESSION_SECRET` de 32 caracteres o más, guardado como variable de entorno en Render
- [ ] `SEED_ADMIN_PASSWORD` y `SEED_USER_PASSWORD` como variables de entorno, nunca en el código
- [ ] Health Check Path en `/healthz`
- [ ] URL pública y enlace a la ejecución del pipeline que desplegó

## Fuentes

- [Render: modelo de responsabilidad compartida](https://render.com/docs/shared-responsibility-model)
- [Render: plan gratuito](https://render.com/docs/free)
- [Render: discos persistentes](https://render.com/docs/disks)
