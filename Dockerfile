# One image for the whole app. The API also serves the built web app, so a single domain is enough.
# Build from the project root:  docker build -t growth-valley .
# Run on port 3000 (set PORT to change it). Set the environment variables in the Hostinger panel, not here.

# 1. Build the web app
FROM node:24-alpine AS web-build
WORKDIR /app
COPY package.json package-lock.json ./
COPY backend/package.json backend/
COPY frontend/package.json frontend/
RUN npm ci --workspace frontend --include=dev
COPY frontend frontend
RUN npm run build -w frontend

# 2. Run the API and serve the web app from the same process
FROM node:24-alpine
WORKDIR /app
ENV NODE_ENV=production \
    PORT=3000 \
    TRUST_PROXY=1 \
    STORAGE=local \
    STORAGE_DIR=/data/files \
    STATIC_DIR=/app/frontend/dist
COPY package.json package-lock.json ./
COPY backend/package.json backend/
COPY frontend/package.json frontend/
RUN npm ci --omit=dev --workspace backend && npm cache clean --force
COPY backend/src backend/src
COPY --from=web-build /app/frontend/dist frontend/dist
# Uploaded files live here. Mount a Hostinger volume on /data/files so they survive updates.
RUN mkdir -p /data/files && chown -R node:node /data
USER node
WORKDIR /app/backend
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=30s --retries=3 \
  CMD wget -qO- "http://127.0.0.1:${PORT}/health/live" || exit 1
CMD ["node", "src/server.js"]
