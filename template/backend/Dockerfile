FROM node:26-alpine@sha256:0b8e30cad39525bc7475b098af04fae90f37a981945a51bc129288087ec9129f AS builder

WORKDIR /app

# Copy backend deps first for layer caching
COPY backend/package*.json backend/.npmrc ./backend/
RUN cd backend && npm ci

# Copy source files (template-core kommt als npm-Dep @efa-one/sdk via npm ci)
COPY backend/tsconfig.json ./backend/
COPY backend/src/ ./backend/src/

# Build TypeScript
# rootDir is "src" → output structure: backend/dist/ (dist/index.js, dist/db/…)
RUN cd backend && npm run build

# Copy non-TS assets (schema.sql etc.) to compiled output location.
# Apps that bundle additional non-TS files (YAML configs, templates, etc.)
# should add their own COPY/RUN steps here.
# locales gibt es nur, wenn das Backend eigene Texte mitbringt.
RUN cp backend/src/db/schema.sql backend/dist/db/schema.sql \
 && if [ -d backend/src/locales ]; then cp -R backend/src/locales backend/dist/locales; fi

# ─── Runtime image ────────────────────────────────────────────────────────────
FROM node:26-alpine@sha256:0b8e30cad39525bc7475b098af04fae90f37a981945a51bc129288087ec9129f
# Kernel-Mindestversion dieser App: das efa Portal liest sie beim Freigeben einer Version, efa-agent prüft
# sie vor dem Ausrollen (Updates aus dem Portal). Heben, sobald die App eine neuere Kernel-Schnittstelle nutzt.
LABEL one.efa.min-kernel="v1.4.0"
# Service-Key dieser App im Kernel (= SERVICE_KEY in .env). Das efa Portal legt die App damit als
# Komponente an, efa-agent prüft Update-Aufträge dagegen. Beim Anlegen der App ersetzen (/new-app).
LABEL one.efa.service-key="template_app"

WORKDIR /app

# APP_VERSION wird vom CI/CD-Workflow als Build-Arg durchgereicht (entspricht dem
# GHCR-Image-Tag). Backend-Code liest sie via process.env.APP_VERSION und kann sie
# z.B. als Default-Dimension in reporting/audit-Events mitgeben — beim Debugging
# weiß man dann, gegen welche Backend-Version eine Zeile geschrieben wurde.
ARG APP_VERSION=dev
ENV APP_VERSION=$APP_VERSION

ENV NODE_ENV=production

# Non-root-Runtime-User. Build-Stage oben bleibt root (ephemer, unkritisch) —
# hier zählt nur, dass der LAUFENDE Prozess kein root ist (Finding #2).
# uid/gid fest auf 100/101, die Werte, die `adduser -S` bisher vergeben hat.
# Seit busybox 1.37.0-r32 (01.12.2026) legt `apk upgrade` den Systembenutzer klogd
# mit genau uid 100/gid 101 an; `adduser -S` vergäbe dann still 101/102, und
# Volumes des bisherigen Benutzers wären nach dem Image-Update nicht mehr
# beschreibbar (EACCES). Den Dienst gibt es im Container nicht, also weg damit.
RUN if getent passwd klogd >/dev/null; then deluser klogd; fi \
 && if getent group klogd >/dev/null; then delgroup klogd; fi \
 && addgroup -S -g 101 app && adduser -S -u 100 -G app app

COPY --from=builder /app/backend/package*.json /app/backend/.npmrc ./
# npm nach dem Prod-Install wieder entfernen: der Runtime-Prozess startet mit
# `node`, npm wird nie gebraucht. Beseitigt CVE-2026-59873 (node-tar DoS im
# gebündelten npm des Base-Images, nur ein Build-Tool) + verkleinert die
# Angriffsfläche. Trivy scannt das gemergte FS → das entfernte npm ist weg.
RUN npm ci --omit=dev \
 && rm -rf /usr/local/lib/node_modules/npm /usr/local/bin/npm /usr/local/bin/npx /root/.npm .npmrc

COPY --from=builder /app/backend/dist ./dist

# Deploy-Bundle: converge-deployer extracted diese Files beim Installieren,
# um Stack-Layout + erwartete ENV-Keys aus dem Image zu lesen.
COPY docker-compose.yml /app/docker-compose.yml
COPY .env.example /app/.env.example

EXPOSE 3001
USER app

# Docker-HEALTHCHECK (Finding #29) auf den /health-Endpoint; busybox-wget vorhanden.
HEALTHCHECK --interval=30s --timeout=3s --start-period=20s --retries=3 \
  CMD wget -q --spider http://127.0.0.1:3001/health || exit 1

CMD ["node", "dist/index.js"]
