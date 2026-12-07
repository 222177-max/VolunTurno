# syntax=docker/dockerfile:1
# Se conserva el lockfile y la versión existente de Astro. Node 24 cumple engines.
FROM node:24-bookworm-slim AS frontend-build
WORKDIR /app/frontend
COPY frontend/package*.json ./
RUN npm ci --include=optional --no-audit --no-fund
COPY frontend/astro.config.mjs frontend/tsconfig.json ./
COPY frontend/src ./src
COPY frontend/public ./public
COPY frontend/scripts ./scripts
ENV PUBLIC_API_URL=/
RUN npm run build

FROM node:24-bookworm-slim AS runtime
WORKDIR /app/backend
ENV NODE_ENV=production SERVE_FRONTEND=1
COPY backend/package*.json ./
RUN npm ci --omit=dev --include=optional --no-audit --no-fund
COPY backend/src ./src
COPY backend/migrations ./migrations
COPY backend/assets ./assets
COPY --from=frontend-build /app/frontend/dist /app/frontend/dist
USER node
EXPOSE 3006
CMD ["npm", "start"]
