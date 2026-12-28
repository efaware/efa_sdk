import { Router } from 'express';
import { createHealthRouter } from '@efa-one/sdk/backend/health';
import { pool } from '../db';

/**
 * Version für /health: der Image-Tag aus der CI (Build-Arg APP_VERSION, z. B. v0.1.0), sonst die Paketversion.
 * Der SDK-Router allein kennt nur npm_package_version, und die fehlt im Image (`node dist/index.js` → "unknown").
 */
function appVersion(): string {
  const tag = process.env.APP_VERSION;
  if (tag && tag !== 'dev') return tag;
  return process.env.npm_package_version ?? 'unknown';
}

// Mounts: GET /, GET /ready
// Register in index.ts as: app.use('/health', healthRouter)
const router = Router();
router.get('/', (_req, res) => {
  res.json({ status: 'ok', version: appVersion() });
});
// GET /ready (Datenbankprüfung) bleibt beim SDK
router.use(createHealthRouter(pool));

export default router;
