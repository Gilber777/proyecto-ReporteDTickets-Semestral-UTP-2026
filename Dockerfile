
# Etapa 1: construir dependencias
FROM node:22-bookworm-slim AS builder

WORKDIR /app

RUN apt-get update \
    && apt-get install -y --no-install-recommends python3 make g++ \
    && rm -rf /var/lib/apt/lists/*

COPY package.json package-lock.json ./

RUN npm ci --omit=dev \
    && npm cache clean --force

# Etapa 2: imagen final
FROM node:22-bookworm-slim AS production

ENV NODE_ENV=production
ENV PORT=3000
ENV DB_PATH=/app/data/dtickets.db

WORKDIR /app

COPY --from=builder /app/node_modules ./node_modules
COPY package.json ./
COPY src ./src

RUN mkdir -p /app/data \
    && chown node:node /app/data

USER node

EXPOSE 3000

CMD ["node", "src/server.js"]
