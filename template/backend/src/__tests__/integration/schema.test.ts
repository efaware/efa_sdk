import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterAll, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { startTestDb, type TestDb } from '../../../test/helpers/pgContainer';

/**
 * Vorlage für DB-Integrationstests: das echte `schema.sql` gegen ein echtes Postgres.
 * Eigene Tabellen der App hier ergänzen, vor allem Fremdschlüssel und Eindeutigkeit.
 */

let db: TestDb;
beforeAll(async () => { db = await startTestDb(); });
beforeEach(async () => { await db.truncateAll(); });
afterAll(async () => { await db?.stop(); });

describe('schema.sql', () => {
  it('läuft bei jedem Start erneut durch, ohne Daten zu verlieren', async () => {
    await db.pool.query(`INSERT INTO app_users (converge_id, name) VALUES ('u-1', 'Erika')`);
    await db.pool.query(readFileSync(join(__dirname, '../../db/schema.sql'), 'utf8'));
    const { rows } = await db.pool.query('SELECT converge_id, name FROM app_users');
    expect(rows).toEqual([{ converge_id: 'u-1', name: 'Erika' }]);
  });

  it('legt je Converge-Benutzer nur einen app_users-Eintrag an', async () => {
    await db.pool.query(`INSERT INTO app_users (converge_id) VALUES ('u-1')`);
    await expect(db.pool.query(`INSERT INTO app_users (converge_id) VALUES ('u-1')`)).rejects.toMatchObject({ code: '23505' });
  });

  it('löscht mit der Person auch ihre gespeicherten Ansichten', async () => {
    await db.pool.query(`INSERT INTO app_users (converge_id) VALUES ('u-1')`);
    await db.pool.query(`INSERT INTO view_preferences (user_id, list_id, prefs) SELECT id, 'items.list', '{}' FROM app_users`);
    await db.pool.query(`DELETE FROM app_users WHERE converge_id = 'u-1'`);
    expect((await db.pool.query('SELECT 1 FROM view_preferences')).rows).toEqual([]);
  });
});
