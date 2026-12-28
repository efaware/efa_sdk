import express, { type Router } from 'express';
import { readCookies } from '../../src/middleware/cookies';

/**
 * Baut eine minimale Express-App wie `src/index.ts` (JSON-Body + Cookie-Middleware)
 * und mountet einen Router darunter. Basis für alle HTTP-basierten
 * API-Integrationstests.
 *
 * Plattform-Blueprint-Baustein (Quelle: Kernel/converge-chat, siehe TESTING.md).
 * Die Cookie-Middleware (`src/middleware/cookies.ts`) ist hier — anders als im
 * Kernel — Pflicht: das SDK liest die Session aus `req.cookies[app_session]`,
 * nicht aus dem rohen Cookie-Header.
 *
 * Beispiel:
 *   const app = buildTestApp('/api/items', itemsRouter);
 *   await request(app).get('/api/items').expect(200);
 */
export function buildTestApp(mountPath: string, router: Router): express.Express {
  const app = express();
  app.use(express.json());
  app.use(readCookies);
  app.use(mountPath, router);
  return app;
}
