import { describe, it, expect, beforeAll, beforeEach, afterAll, vi } from 'vitest';
import request from '../../../test/helpers/testRequest';
import express from 'express';
import { readCookies } from '../../middleware/cookies';
import { startTestDb, type TestDb } from '../../../test/helpers/sqliteDb';
import { makeRsaKeypair, makePlatformToken } from '../../../test/factories';

/**
 * Durchstich Cookie-Middleware → SDK: Der Exchange setzt `app_session`, die
 * Middleware legt es in `req.cookies`, und `requireAuth` findet es dort. Früher
 * lieferte `cookie-parser` `req.cookies`; geht hier etwas schief, ist jede
 * geschützte Route der App 401.
 *
 * `requireAuth` fragt den Sitzungsstatus live beim Kernel ab (`serviceClient` →
 * `CONVERGE_GATEWAY_URL`). Das SDK merkt sich `fetch` beim Laden, deshalb wird
 * der Kernel hier vor jedem Import per `vi.hoisted` ersetzt.
 *
 * Geschützte Route ist `GET /api/auth/permissions` aus dem SDK-Router (hinter
 * `requireAuth`) — bewusst kein eigener Test-Handler, den CodeQL als Route ohne
 * Rate-Limit melden würde.
 */

const { kernelCalls, ORIGINAL_FETCH } = vi.hoisted(() => {
  const calls: string[] = [];
  const original = globalThis.fetch;
  process.env.CONVERGE_GATEWAY_URL = 'http://gateway.test';
  globalThis.fetch = (async (input: string | URL | Request) => {
    const url = String(input);
    calls.push(url);
    const body = url.includes('/permissions') ? { keys: ['template_app.default'] } : { active: true };
    return new Response(JSON.stringify(body), {
      status: 200,
      headers: { 'Content-Type': 'application/json' },
    });
  }) as typeof fetch;
  return { kernelCalls: calls, ORIGINAL_FETCH: original };
});

const { poolHolder } = vi.hoisted(() => ({ poolHolder: { value: null as unknown } }));
vi.mock('../../db', () => ({ pool: poolHolder.value }));

const keys = makeRsaKeypair();
let db: TestDb;
let app: express.Express;

const ORIGINAL = {
  JWT_PUBLIC_KEY: process.env.JWT_PUBLIC_KEY,
  APP_SESSION_SECRET: process.env.APP_SESSION_SECRET,
  APP_SESSION_COOKIE_NAME: process.env.APP_SESSION_COOKIE_NAME,
  APP_SESSION_COOKIE_PATH: process.env.APP_SESSION_COOKIE_PATH,
};

beforeAll(async () => {
  process.env.JWT_PUBLIC_KEY = keys.publicKeyB64;
  process.env.APP_SESSION_SECRET = 'test-session-secret-0123456789abcdef';

  db = await startTestDb();
  poolHolder.value = db.pool;
  const authRouter = (await import('../../routes/auth')).default;

  // Aufbau wie src/index.ts: Cookie-Middleware vor den Routen.
  app = express();
  app.use(express.json());
  app.use(readCookies);
  app.use('/api/auth', authRouter);
});

beforeEach(async () => {
  await db.truncateAll();
  kernelCalls.length = 0;
  delete process.env.APP_SESSION_COOKIE_NAME;
  delete process.env.APP_SESSION_COOKIE_PATH;
});

afterAll(async () => {
  await db.stop();
  globalThis.fetch = ORIGINAL_FETCH;
  delete process.env.CONVERGE_GATEWAY_URL;
  for (const [key, value] of Object.entries(ORIGINAL)) {
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
});

/** Tauscht ein Plattform-Token und liefert das `name=wert` des Sitzungs-Cookies. */
async function exchange(cookieName = 'app_session', sub = 'converge-uuid-1'): Promise<string> {
  const res = await request(app)
    .post('/api/auth/exchange')
    .send({ token: makePlatformToken(keys.privateKeyPem, { sub }) });
  expect(res.status).toBe(200);
  const setCookie = (res.headers['set-cookie'] as unknown as string[]).find((c) =>
    c.startsWith(`${cookieName}=`),
  );
  expect(setCookie).toBeDefined();
  return setCookie!.split(';')[0];
}

describe('requireAuth liest app_session über die Cookie-Middleware', () => {
  it('lässt mit dem Cookie aus dem Exchange durch und fragt den Kernel nach dem Status', async () => {
    // Arrange
    const cookie = await exchange();

    // Act
    const res = await request(app).get('/api/auth/permissions').set('Cookie', `theme=dark; ${cookie}`);

    // Assert
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ keys: ['template_app.default'] });
    // Erst der Sitzungsstatus (requireAuth), dann die Permissions der Person.
    expect(kernelCalls).toHaveLength(2);
    expect(kernelCalls[1]).toMatch(/\/api\/internal\/users\/converge-uuid-1\/permissions$/);
    expect(kernelCalls[0]).toMatch(
      /^http:\/\/gateway\.test\/api\/gateway\/converge_access\/api\/internal\/sessions\/.+\/status\?sub=converge-uuid-1/,
    );
  });

  it('antwortet ohne Cookie mit 401, ohne den Kernel zu fragen', async () => {
    // Act
    const res = await request(app).get('/api/auth/permissions');

    // Assert
    expect(res.status).toBe(401);
    expect(res.body).toEqual({ error: 'Not authenticated' });
    expect(kernelCalls).toHaveLength(0);
  });

  it('nimmt bei zwei gleichnamigen Cookies das erste (wie der Browser es nach Pfadlänge ordnet)', async () => {
    // Arrange
    const cookie = await exchange();

    // Act
    const vorne = await request(app).get('/api/auth/permissions').set('Cookie', `${cookie}; app_session=veraltet`);
    const hinten = await request(app).get('/api/auth/permissions').set('Cookie', `app_session=veraltet; ${cookie}`);

    // Assert
    expect(vorne.status).toBe(200);
    expect(hinten.status).toBe(401);
    expect(hinten.body).toEqual({ error: 'Session invalid or expired' });
  });
});

describe('Exchange liest req.cookies für den Übergang auf den App-Pfad', () => {
  it('löscht ein mitgeschicktes altes Cookie auf "/" bei eigenem Cookie-Namen', async () => {
    // Arrange – wie im gebauten Image: eigener Name, Pfad /apps/<key>/.
    process.env.APP_SESSION_COOKIE_NAME = 'tpl_app_session';
    process.env.APP_SESSION_COOKIE_PATH = '/apps/tpl/';

    // Act
    const res = await request(app)
      .post('/api/auth/exchange')
      .set('Cookie', 'tpl_app_session=alt')
      .send({ token: makePlatformToken(keys.privateKeyPem) });

    // Assert
    expect(res.status).toBe(200);
    const setCookies = res.headers['set-cookie'] as unknown as string[];
    expect(setCookies[0]).toMatch(/^tpl_app_session=[^;]+;.*Path=\/apps\/tpl\//);
    expect(setCookies.some((c) => /^tpl_app_session=;.*Path=\/;/.test(c))).toBe(true);
  });

  it('lässt ohne altes Cookie nichts löschen', async () => {
    // Arrange
    process.env.APP_SESSION_COOKIE_NAME = 'tpl_app_session';
    process.env.APP_SESSION_COOKIE_PATH = '/apps/tpl/';

    // Act
    const res = await request(app)
      .post('/api/auth/exchange')
      .send({ token: makePlatformToken(keys.privateKeyPem) });

    // Assert
    const setCookies = res.headers['set-cookie'] as unknown as string[];
    expect(setCookies).toHaveLength(1);
  });
});
