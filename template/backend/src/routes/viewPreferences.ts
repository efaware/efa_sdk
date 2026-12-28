import { Router, type Response } from 'express';
import { pool } from '../db';
import { requireAuth, type AuthRequest } from '../middleware/auth';

/**
 * Gespeicherte Ansicht einer `DataTable` (Spalten, Sortierung, Filter) je Benutzer und Liste.
 * Gegenstelle von `createViewPreferencesClient` aus `@efa-one/sdk/frontend/viewPreferences`:
 *
 *   GET    /api/view-preferences/:listId → 200 JSON, 204 = keine gespeicherte Ansicht
 *   PUT    /api/view-preferences/:listId → speichern
 *   DELETE /api/view-preferences/:listId → zurück zur Vorgabe
 *
 * Jeder sieht und ändert nur die eigene Ansicht, `requireAuth` reicht deshalb. `req.user.sub`
 * ist die ID in `app_users`; wird die Person gelöscht, geht ihre Ansicht mit (ON DELETE CASCADE).
 */
const router = Router();
const LIST_ID = /^[\w.-]{1,100}$/;

router.use(requireAuth);

router.param('listId', (_req, res, next, listId: string) => {
  if (LIST_ID.test(listId)) return next();
  res.status(400).json({ error: 'Ungültige Listen-ID' });
});

router.get('/:listId', async (req: AuthRequest, res: Response) => {
  const { rows } = await pool.query<{ prefs: string }>(
    'SELECT prefs FROM view_preferences WHERE user_id = $1 AND list_id = $2',
    [req.user!.sub, req.params.listId],
  );
  if (rows.length === 0) return void res.status(204).end();
  res.json(JSON.parse(rows[0].prefs));
});

router.put('/:listId', async (req: AuthRequest, res: Response) => {
  const prefs: unknown = req.body;
  if (typeof prefs !== 'object' || prefs === null || Array.isArray(prefs)) {
    return void res.status(400).json({ error: 'Ein JSON-Objekt wird erwartet' });
  }
  await pool.query(
    `INSERT INTO view_preferences (user_id, list_id, prefs) VALUES ($1, $2, $3)
     ON CONFLICT (user_id, list_id) DO UPDATE SET prefs = excluded.prefs, updated_at = CURRENT_TIMESTAMP`,
    [req.user!.sub, req.params.listId, JSON.stringify(prefs)],
  );
  res.status(204).end();
});

router.delete('/:listId', async (req: AuthRequest, res: Response) => {
  await pool.query('DELETE FROM view_preferences WHERE user_id = $1 AND list_id = $2', [req.user!.sub, req.params.listId]);
  res.status(204).end();
});

export default router;
