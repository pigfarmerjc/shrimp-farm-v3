FROM node:20-slim AS frontend-build
WORKDIR /app/frontend
COPY frontend/package.json frontend/package-lock.json* ./
RUN npm install
COPY frontend/ ./
ENV NODE_OPTIONS="--max-old-space-size=1536"
RUN npm run build

FROM node:20-slim
RUN apt-get update && apt-get install -y --no-install-recommends sqlite3 ca-certificates \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /app/backend
COPY backend/package.json backend/package-lock.json* ./
RUN npm install --omit=dev
COPY backend/ ./
COPY scripts/ /app/scripts/
COPY --from=frontend-build /app/backend/public ./public

EXPOSE 5000
ENV PORT=5000
ENV NODE_ENV=production
ENV DATABASE_PATH=/app/backend/data/shrimp_v3.sqlite
ENV UPLOADS_PATH=/app/backend/data/uploads
ENV OTA_DIR=/app/backend/data/ota

CMD ["npm", "start"]
