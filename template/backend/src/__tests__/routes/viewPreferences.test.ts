import { loginAs, type TestLogin } from '../../../test/helpers/session';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import type express from 'express';
import request from '../../../test/helpers/testRequest';
import { buildTestApp } from '../../../test/helpers/testApp';
import { startTestDb, type TestDb } from '../../../test/helpers/sqliteDb';

const { holder } = vi.hoisted(() => ({ holder: { pool: null as unknown } }));
vi.mock('../../db', () => ({ get pool() { return holder.pool; } }));

let db: TestDb;
let app: express.Express;

async function person(): Promise<TestLogin> {
  const login = loginAs();
  await db.pool.query('INSERT INTO app_users (id, converge_id) VALUES ($1, $2)', [login.userId, login.convergeId]);
  return login;
}

beforeAll(async () => {
  db = await startTestDb();
  holder.pool = db.pool;
  app = buildTestApp('/api/view-preferences', (await import('../../routes/viewPreferences')).default);
});
beforeEach(() => db.truncateAll());
afterAll(() => db.stop());

const URL = '/api/view-preferences/items.list';

describe('/api/view-preferences', () => {
  it('speichert, überschreibt, liefert und löscht die eigene Ansicht', async () => {
    const { cookie } = await person();
    expect((await request(app).get(URL).set('Cookie', cookie)).status).toBe(204);

    expect((await request(app).put(URL).set('Cookie', cookie).send({ version: 1 })).status).toBe(204);
    expect((await request(app).put(URL).set('Cookie', cookie).send({ version: 2, sort: 'name' })).status).toBe(204);
    const saved = await request(app).get(URL).set('Cookie', cookie);
    expect(saved.status).toBe(200);
    expect(saved.body).toEqual({ version: 2, sort: 'name' });

    expect((await request(app).delete(URL).set('Cookie', cookie)).status).toBe(204);
    expect((await request(app).get(URL).set('Cookie', cookie)).status).toBe(204);
  });

  it('trennt Benutzer und Listen', async () => {
    const [a, b] = [await person(), await person()];
    await request(app).put(URL).set('Cookie', a.cookie).send({ version: 1 });
    expect((await request(app).get(URL).set('Cookie', b.cookie)).status).toBe(204);
    expect((await request(app).get('/api/view-preferences/other.list').set('Cookie', a.cookie)).status).toBe(204);
  });

  it('verschwindet mit der Person', async () => {
    const { cookie, userId } = await person();
    await request(app).put(URL).set('Cookie', cookie).send({ version: 1 });
    await db.pool.query('DELETE FROM app_users WHERE id = $1', [userId]);
    expect((await db.pool.query('SELECT 1 FROM view_preferences')).rows).toHaveLength(0);
  });

  it('weist fremde Formen und ungültige Listen-IDs mit 400 ab', async () => {
    const { cookie } = await person();
    expect((await request(app).put(URL).set('Cookie', cookie).send([1])).status).toBe(400);
    expect((await request(app).get('/api/view-preferences/a%20b').set('Cookie', cookie)).status).toBe(400);
  });

  it('verlangt eine aktive Sitzung', async () => {
    expect((await request(app).get(URL)).status).toBe(401);
    const login = await person();
    login.revoke();
    expect((await request(app).get(URL).set('Cookie', login.cookie)).status).toBe(401);
  });
});
