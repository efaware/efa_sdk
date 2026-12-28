import express from 'express';
import path from 'path';
import { pool } from './db';
import { initDb } from './db/init';
import { seedDefaults } from './db/seed';
import authRouter from './routes/auth';
import healthRouter from './routes/health';
import openapiRouter from './routes/openapi';
import viewPreferencesRouter from './routes/viewPreferences';
import { registerPermissions } from '@efa-one/sdk/backend/permissions';
import { registerApiMetadata } from '@efa-one/sdk/backend/apiRegistry';
import { onUserDeleted } from '@efa-one/sdk/backend/userDeletions';
import { deleteUserData } from './userDeletions';
import { readCookies } from './middleware/cookies';
import { corsFromEnv } from './middleware/cors';
import { jsonErrors } from './middleware/errors';

// ─── Structured logging ───────────────────────────────────────────────────────

function log(level: string, msg: string, extra?: Record<string, unknown>): void {
  console.log(JSON.stringify({ level, msg, timestamp: new Date().toISOString(), ...extra }));
}

// ─── App setup ────────────────────────────────────────────────────────────────

const app = express();
const PORT = parseInt(process.env.PORT ?? '3001', 10);
const SERVICE_KEY = process.env.SERVICE_KEY ?? 'template_app';

app.use(corsFromEnv());
app.use(express.json());
app.use(readCookies);

// ─── Routes ───────────────────────────────────────────────────────────────────

app.use('/health', healthRouter);
app.use('/api/openapi.json', openapiRouter);
app.use('/api/auth', authRouter);
app.use('/api/view-preferences', viewPreferencesRouter);

// Dev routes – nur bei ausdrücklich ENVIRONMENT=development und nie im gebauten
// Image. Fehlt ENVIRONMENT oder steht etwas anderes drin (production, staging,
// Tippfehler), bleibt /dev/token aus. NODE_ENV=production setzen beide Dockerfiles:
// Bestandsinstanzen tragen aus älteren .env.example-Fassungen noch
// ENVIRONMENT=development in der App-.env, das darf dort nichts freischalten.
if (process.env.ENVIRONMENT === 'development' && process.env.NODE_ENV !== 'production') {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const devRouter = require('./routes/dev').default;
  app.use('/dev', devRouter);
  log('warn', 'Dev routes enabled – do not use in production');
}

// ─── Static SPA (Single-Container-Stack) ───────────────────────────────────────
// Im Standard-Stack (3 Container) bedient der Frontend-nginx die SPA — dieser
// Block bleibt dann inaktiv (SERVE_STATIC ungesetzt). Im Single-Container-Stack
// liefert dieses Backend das gebaute Frontend selbst aus (eine Origin für SPA +
// API + /health), damit das Gateway /apps/{serviceKey}/ direkt hierher routen kann.
if (process.env.SERVE_STATIC === 'true') {
  const staticDir = process.env.STATIC_DIR ?? path.join(__dirname, '../../../public');
  const indexHtml = path.join(staticDir, 'index.html');

  app.use(
    express.static(staticDir, {
      index: false, // index.html liefern wir per Fallback (mit no-cache)
      setHeaders: (res, filePath) => {
        // Gehashte Vite-Assets sind unveränderlich; index.html nie cachen.
        if (filePath.endsWith('.html')) {
          res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
        } else {
          res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
        }
      },
    }),
  );

  // SPA-Fallback: alle GETs außer API/Health/Dev liefern index.html.
  app.use((req, res, next) => {
    if (req.method !== 'GET') return next();
    if (
      req.path.startsWith('/api') ||
      req.path === '/health' ||
      req.path.startsWith('/health/') ||
      req.path.startsWith('/dev')
    ) {
      return next();
    }
    res.setHeader('Cache-Control', 'no-cache, no-store, must-revalidate');
    res.sendFile(indexHtml);
  });

  log('info', 'Static SPA serving enabled', { staticDir });
}

// Muss als letzte Middleware stehen, sonst antwortet Express bei Fehlern mit HTML.
app.use(jsonErrors);

// ─── Graceful shutdown ────────────────────────────────────────────────────────

process.on('SIGTERM', async () => {
  log('info', 'SIGTERM received, shutting down gracefully');
  await pool.end();
  process.exit(0);
});

process.on('SIGINT', async () => {
  log('info', 'SIGINT received, shutting down gracefully');
  await pool.end();
  process.exit(0);
});

// ─── Start ────────────────────────────────────────────────────────────────────

async function startServer(): Promise<void> {
  try {
    await initDb();
    await seedDefaults();
    // Daten gelöschter Benutzer entfernen (Pflicht, CLAUDE.md → „Gelöschte Benutzer“).
    onUserDeleted(deleteUserData);
    app.listen(PORT, async (err?: Error) => {
      // Express 5 ruft den Callback auch bei einem Startfehler auf, z. B. bei belegtem Port.
      if (err) {
        log('error', 'Failed to start server', { err: String(err) });
        process.exit(1);
      }
      log('info', `Server started`, { port: PORT, environment: process.env.ENVIRONMENT ?? '(unset)' });

      // ── Custom Permissions bei Converge registrieren ─────────────────────
      // Der Kernel legt automatisch nur .default an — jede weitere Permission
      // (auch ein .admin) muss hier gemeldet werden; nicht gemeldete Keys entfernt er.
      // Array leer lassen wenn die App keine feingranularen Permissions braucht.
      // INTAKE: docs/intake.md §1 — Liste muss synchron zu §1 + zu
      //   routes/openapi.ts:x-converge.default_permissions sein.
      await registerPermissions(SERVICE_KEY, [
        // { key: 'readonly',   displayName: 'Nur Lesen', level: 1 },
        // { key: 'can-export', displayName: 'Export',    level: 2 },
      ]);

      // ── API-Capabilities für MCP-Agent registrieren ──────────────────────
      // Jede Capability entspricht einem MCP-Tool. URL-Parameter in endpointPath
      // mit :name-Notation (z.B. '/api/items/:id') – muss auch im requestSchema als Property vorkommen.
      // INTAKE: docs/intake.md §7 — bei §7 = (a) den ganzen Block entfernen.
      await registerApiMetadata(SERVICE_KEY, {
        description: 'Kurzbeschreibung dieser App (1-2 Sätze, was die App tut).',
        capabilities: [
          // {
          //   capabilityKey: 'list_items',
          //   endpointPath: '/api/items',
          //   method: 'GET',
          //   description: 'Alle Items auflisten',
          //   tags: ['items', 'read'],
          // },
        ],
      });
    });
  } catch (err) {
    log('error', 'Failed to start server', { err: String(err) });
    process.exit(1);
  }
}

startServer();
