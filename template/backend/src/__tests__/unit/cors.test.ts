import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import express, { type NextFunction, type Request, type Response } from 'express';
import request from '../../../test/helpers/testRequest';
import { corsFromEnv } from '../../middleware/cors';

/** Eigene CORS-Middleware statt des Pakets `cors`: wer die API mit der Sitzung aufrufen darf. */

const PARTNER = 'https://partner.example.de';
const routed = vi.fn();

function app(env: NodeJS.ProcessEnv) {
  const a = express();
  a.use(corsFromEnv(env));
  a.use((_req: Request, res: Response) => { routed(); res.json({ ok: true }); });
  a.use((_err: Error, _req: Request, res: Response, _next: NextFunction) => { res.status(500).json({ error: 'gesperrt' }); });
  return a;
}

beforeEach(() => { routed.mockClear(); vi.spyOn(console, 'warn').mockImplementation(() => {}); });
afterEach(() => { vi.restoreAllMocks(); });

describe('mit CORS_ORIGINS', () => {
  const env = { CORS_ORIGINS: ` ${PARTNER} , ,http://localhost:5173`, NODE_ENV: 'production' };

  it('lässt eine genannte Origin mit Zugangsdaten zu', async () => {
    const res = await request(app(env)).get('/api/x').set('Origin', PARTNER);
    expect(res.status).toBe(200);
    expect(res.headers['access-control-allow-origin']).toBe(PARTNER);
    expect(res.headers['access-control-allow-credentials']).toBe('true');
    expect(res.headers.vary).toMatch(/Origin/);
    expect(console.warn).not.toHaveBeenCalled();
  });

  it.each([`${PARTNER}.evil.de`, 'http://partner.example.de', `${PARTNER}:8443`, 'null'])('sperrt %s vor der Route', async (origin) => {
    const res = await request(app(env)).post('/api/x').set('Origin', origin).send({});
    expect(res.status).toBe(500);
    expect(res.headers['access-control-allow-origin']).toBeUndefined();
    expect(routed).not.toHaveBeenCalled();
  });

  it('lässt Anfragen ohne Origin (gleiche Seite, Server) durch', async () => {
    const res = await request(app(env)).get('/api/x');
    expect(res.status).toBe(200);
    expect(res.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('beantwortet den Preflight selbst', async () => {
    const res = await request(app(env)).options('/api/x').set('Origin', PARTNER)
      .set('Access-Control-Request-Method', 'PATCH').set('Access-Control-Request-Headers', 'content-type');
    expect(res.status).toBe(204);
    expect(res.headers['access-control-allow-methods']).toContain('PATCH');
    expect(res.headers['access-control-allow-headers']).toBe('content-type');
    expect(routed).not.toHaveBeenCalled();
    const plain = await request(app(env)).options('/api/x').set('Origin', PARTNER).set('Access-Control-Request-Method', 'GET');
    expect(plain.headers['access-control-allow-headers']).toBeUndefined();
  });
});

describe('ohne CORS_ORIGINS', () => {
  it('Produktion: keine CORS-Header, dafür eine Warnung beim Start', async () => {
    const res = await request(app({ NODE_ENV: 'production' })).get('/api/x').set('Origin', PARTNER);
    expect(res.status).toBe(200);
    expect(res.headers['access-control-allow-origin']).toBeUndefined();
    expect(console.warn).toHaveBeenCalledOnce();
  });

  it('Entwicklung: nur dieser Rechner', async () => {
    const dev = app({});
    for (const origin of ['http://localhost:5173', 'http://127.0.0.1:3000']) {
      expect((await request(dev).get('/').set('Origin', origin)).headers['access-control-allow-origin']).toBe(origin);
    }
    for (const origin of ['http://localhost.evil.de', PARTNER]) {
      const res = await request(dev).get('/').set('Origin', origin);
      expect(res.status).toBe(200);
      expect(res.headers['access-control-allow-origin']).toBeUndefined();
    }
  });

  it('liest ohne Argument die Umgebung des Prozesses', async () => {
    vi.stubEnv('CORS_ORIGINS', PARTNER);
    const a = express();
    a.use(corsFromEnv());
    a.get('/', (_req, res) => { res.json({}); });
    expect((await request(a).get('/').set('Origin', PARTNER)).headers['access-control-allow-origin']).toBe(PARTNER);
    vi.unstubAllEnvs();
  });
});
