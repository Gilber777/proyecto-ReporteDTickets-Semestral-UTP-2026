# Check 5: pipeline DevSecOps, SBOM y GHCR

> Proyecto integrador DTickets, Aplicaciones Seguras (UTP).

Este documento describe los controles DevSecOps implementados en el repositorio mediante GitHub Actions, Docker, Trivy, Gitleaks, Dependabot, Syft (SBOM) y GitHub Container Registry (GHCR).

## 1. Flujo de CI/CD y disparadores

El pipeline está definido en `.github/workflows/ci-security.yml` (`CI - Pruebas y Seguridad`).

- **Disparadores (`on`):**
  - `push` en las ramas `main` y `devops/pipeline-seguro`.
  - `pull_request` hacia `main`.
- **Permisos globales (mínimo privilegio):**
  - `permissions: contents: read` a nivel de workflow.
  - El permiso `packages: write` se otorga **únicamente** al job `publish-ghcr`.

## 2. Jobs implementados

| Job | Qué hace | Falla el pipeline si... |
| --- | --- | --- |
| `secret-scan` | Ejecuta `gitleaks/gitleaks-action@v3` con `fetch-depth: 0` para analizar secretos en el historial del repositorio (`GITLEAKS_ENABLE_COMMENTS: false`). | Detecta un secreto expuesto. |
| `tests-and-audit` | Configura Node.js 22 (`actions/setup-node@v7`), instala con `npm ci`, ejecuta `npm test` y corre `npm audit --audit-level=high`. | Falla alguna prueba automatizada o existe una vulnerabilidad `HIGH`/`CRITICAL`. |
| `docker-build-scan` | Construye la imagen multi-stage (`Dockerfile`), la escanea con `aquasecurity/trivy-action@v0.36.0` (`os,library`, `HIGH,CRITICAL`, `ignore-unfixed: true`, `exit-code: '1'`), genera el SBOM CycloneDX JSON con Syft (`anchore/sbom-action@v0`) sobre la **imagen construida** y lo sube como artefacto. | Falla el build, Trivy encuentra vulnerabilidades `HIGH`/`CRITICAL` corregibles o no se genera `sbom.cdx.json`. |
| `publish-ghcr` | Inicia sesión en `ghcr.io` con `docker/login-action@v3` y `GITHUB_TOKEN`, construye y publica la imagen en GHCR. | Falla alguno de los tres jobs previos (`needs`) o falla el push al registro. |

## 3. Dependabot

Configurado en `.github/dependabot.yml` con revisiones semanales (`weekly`) para:
- `npm` (límite de 5 PRs abiertos, etiquetas `dependencies` y `security`).
- `github-actions` (límite de 5 PRs abiertos).

## 4. Endurecimiento de la imagen Docker (`Dockerfile`)

- Build *multi-stage* basado en `node:22-bookworm-slim`.
- Etapa `builder` instala herramientas de compilación para dependencias nativas (`better-sqlite3`, `bcrypt`) y ejecuta `npm ci --omit=dev`.
- Etapa `production` elimina `npm` y `npx`, copia `node_modules`, `package.json`, `src/` y `public/`, crea `/app/data` con dueño `node:node` y ejecuta la aplicación como usuario sin privilegios (`USER node`).
- Variables por defecto: `NODE_ENV=production`, `PORT=3000`, `DB_PATH=/app/data/dtickets.db`.

## 5. SBOM (Software Bill of Materials)

- **Herramienta:** Syft (a través de `anchore/sbom-action@v0`).
- **Origen:** imagen Docker real recién construida (`dtickets:${{ github.sha }}`), no únicamente `package.json`.
- **Formato:** CycloneDX JSON (`cyclonedx-json`).
- **Archivo generado en CI:** `sbom.cdx.json` (no se versiona en Git).
- **Artefacto de GitHub Actions:** `dtickets-sbom-cyclonedx` (retención de **30 días**, `if-no-files-found: error`).

### Cómo descargar el SBOM
1. Abre la pestaña **Actions** del repositorio en GitHub.
2. Selecciona una ejecución completada del workflow **CI - Pruebas y Seguridad**.
3. En la sección **Artifacts**, descarga **`dtickets-sbom-cyclonedx`**.
4. Descomprime el archivo `.zip` para obtener `sbom.cdx.json`.

## 6. Publicación en GitHub Container Registry (GHCR)

- **Dirección de la imagen:** `ghcr.io/gilber777/dtickets`
- **Etiquetas publicadas:**
  - `ghcr.io/gilber777/dtickets:<commit-sha>` (trazabilidad exacta del commit).
  - `ghcr.io/gilber777/dtickets:latest` (última construcción válida de `main`).
- **Autenticación:** `docker/login-action@v3` usando `GITHUB_TOKEN` (no requiere PAT).
- **Condición de seguridad:**
  - `if: github.event_name == 'push' && github.ref == 'refs/heads/main'`
  - **Nunca** se publica desde eventos `pull_request` ni desde ramas distintas a `main`.
  - Depende explícitamente (`needs`) de que `secret-scan`, `tests-and-audit` y `docker-build-scan` hayan terminado con éxito.

## 7. Alcance actual y pendientes

- **Implementado en código/CI:** GitHub Actions, Gitleaks, `npm test`, `npm audit --audit-level=high`, Dependabot, Dockerfile endurecido, Trivy, SBOM CycloneDX JSON y publicación en GHCR.
- **No integrado todavía en GitHub Actions:** SonarQube Cloud (su análisis previo se documenta por separado en [04-sast.md](04-sast.md)).
- **Pendiente de completar:** despliegue en Render y verificación pública (documentado en [06-nube.md](06-nube.md)).
