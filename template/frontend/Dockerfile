FROM node:26-alpine@sha256:0b8e30cad39525bc7475b098af04fae90f37a981945a51bc129288087ec9129f AS builder

ARG APP_VERSION=dev
ENV APP_VERSION=$APP_VERSION

WORKDIR /app

# Copy frontend deps first for layer caching
COPY frontend/package*.json frontend/.npmrc ./frontend/
RUN cd frontend && npm ci

# Copy frontend source (@efa-one/sdk kommt via npm ci aus node_modules)
COPY frontend/ ./frontend/
# User guide for the kernel help dialog (APPINFO.md, APPINFO.<lang>.md). README.md keeps
# the wildcard from matching nothing, which would abort the build.
COPY README.md APPINFO*.md ./

# Skip tsc type-check in Docker — Vite handles the actual bundling with its own
# TS transform; @efa-one/sdk wird aus node_modules aufgelöst.
RUN cd frontend && npx vite build

# ─── Runtime image ────────────────────────────────────────────────────────────
# nginx-unprivileged (offizielles nginx-Org-Image, BSD-2): läuft als non-root
# User `nginx` (uid 101), lauscht auf 8080 statt 80, pid + temp-Pfade unter /tmp.
# Damit non-root + read-only-Rootfs ohne manuelles Verbiegen (Findings #2/#22).
# Quelle ghcr.io/nginx/nginx-unprivileged: nginx baut das Image seit 10/2026 nur
# noch dort; nginxinc/nginx-unprivileged auf Docker Hub blieb auf 1.31.7 stehen.
FROM ghcr.io/nginx/nginx-unprivileged:alpine@sha256:91ef99031c8597c197829080207d8c44cf057ec0f9bbd3b1bfe5824281b4900c

COPY --from=builder /app/frontend/dist /usr/share/nginx/html
COPY frontend/nginx.conf /etc/nginx/conf.d/default.conf

# Container-Port 8080 (unprivilegiert); der Host-Port (FRONTEND_PORT) bleibt gleich,
# nur das Mapping im Compose zeigt jetzt auf :8080.
EXPOSE 8080

HEALTHCHECK --interval=30s --timeout=3s --start-period=10s --retries=3 \
  CMD wget -q --spider http://127.0.0.1:8080/ || exit 1
