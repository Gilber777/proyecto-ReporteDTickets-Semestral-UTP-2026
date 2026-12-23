
# Etapa 1: construir dependencias
FROM node:22-bookworm-slim AS builder

WORKDIR /app

# Herramientas necesarias para compilar dependencias nativas
RUN apt-get update \
    && apt-get install -y --no-install-recommends python3 make g++ \
    && rm -rf /var/lib/apt/lists/*

# Copiar archivos de dependencias
COPY package.json package-lock.json ./

# Instalar dependencias de producción sin ejecutar scripts arbitrarios de terceros
RUN npm ci --omit=dev --ignore-scripts \
    && npm rebuild bcrypt \
    && npm cache clean --force

# Etapa 2: imagen final de producción
FROM node:22-bookworm-slim AS production

ENV NODE_ENV=production
ENV PORT=3000
ENV DB_PATH=/app/data/dtickets.db

WORKDIR /app

# Eliminar npm y npx: no se necesitan para ejecutar la aplicación
RUN rm -rf /usr/local/lib/node_modules/npm \
    /usr/local/bin/npm \
    /usr/local/bin/npx

# Copiar dependencias de producción
COPY --from=builder /app/node_modules ./node_modules

# Copiar archivos de la aplicación
COPY package.json ./
COPY src ./src
COPY public ./public

# Preparar directorio de base de datos
RUN mkdir -p /app/data \
    && chown node:node /app/data

# Ejecutar como usuario sin privilegios
USER node

EXPOSE 3000

CMD ["node", "src/server.js"]
