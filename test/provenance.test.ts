import { describe, it, expect, vi, beforeEach } from 'vitest';
import jwt from 'jsonwebtoken';
import crypto from 'crypto';
import express from 'express';
import { readCookies } from './helpers-cookies';
import request from './helpers/testRequest';
import type { Response } from 'express';
import {
  requireRegistryKey,
  requireInternalOrAuth,
  requireInternalOrAdminOrPermission,
} from '../src/backend/auth';
import type { AuthRequest } from '../src/backend/auth';
import { resetGuardMisconfigurationLog } from '../src/backend/auth';
import {
  ANY_SERVICE,
  KERNEL_CALLER,
  verifyServiceProvenance,
  resetProvenanceReplayCache,
  provenanceReplayCacheSize,
  PROVENANCE_REPLAY_CACHE_MAX,
} from '../src/backend/serviceProvenance';

// efa #287: Provenance-Guards prüfen seit 1.23 Aufrufer, Alter und Einmaligkeit.
// efa #402 (2.0): allowedCallers ist Pflicht, Tokens ohne jti sind ungültig.

const ANY = { allowedCallers: ANY_SERVICE } as const;

const { privateKey, publicKey } = crypto.generateKeyPairSync('rsa', {
  modulusLength: 2048,
  publicKeyEncoding: { type: 'spki', format: 'pem' },
  privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
});

const getUserPermissionsMock = vi.fn();
vi.mock('../src/backend/permissionClient', () => ({
  getUserPermissions: (...args: unknown[]) => getUserPermissionsMock(...args),
}));
const serviceCallMock = vi.fn();
vi.mock('../src/backend/serviceClient', () => ({
  serviceClient: { call: (...args: unknown[]) => serviceCallMock(...args) },
}));

beforeEach(() => {
  vi.stubEnv('JWT_PUBLIC_KEY', Buffer.from(publicKey).toString('base64'));
  vi.stubEnv('SERVICE_KEY', 'myapp');
  vi.stubEnv('APP_SESSION_SECRET', 'provenance-test-secret-0123456789abcdef');
  resetProvenanceReplayCache();
  resetGuardMisconfigurationLog();
  getUserPermissionsMock.mockReset();
  serviceCallMock.mockReset();
  serviceCallMock.mockResolvedValue({ active: true });
});

function mint(opts: { sub?: string; aud?: string; iss?: string; jti?: string | null; expiresIn?: number; iat?: number } = {}): string {
  const payload: Record<string, unknown> = {};
  if (opts.iat !== undefined) payload.iat = opts.iat;
  const signOpts: jwt.SignOptions = {
    algorithm: 'RS256',
    issuer: opts.iss ?? 'converge-gateway',
    audience: opts.aud ?? 'myapp',
    subject: opts.sub ?? 'converge_chat',
    expiresIn: opts.expiresIn ?? 60,
  };
  if (opts.jti !== null) signOpts.jwtid = opts.jti ?? crypto.randomUUID();
  return jwt.sign(payload, privateKey, signOpts);
}

function req(token?: string, extra: Record<string, unknown> = {}): AuthRequest {
  return { headers: token ? { 'x-service-token': token } : {}, cookies: {}, ...extra } as unknown as AuthRequest;
}

function mockRes(): Response {
  return { status: vi.fn().mockReturnThis(), json: vi.fn().mockReturnThis() } as unknown as Response;
}

const nowSec = (): number => Math.floor(Date.now() / 1000);

describe('verifyServiceProvenance', () => {
  it('accepts a valid token and exposes the caller', () => {
    const r = req(mint());
    expect(verifyServiceProvenance(r, ANY)).toEqual({ ok: true, caller: 'converge_chat' });
    expect(r.callerService).toBe('converge_chat');
  });

  it('reports a missing token', () => {
    expect(verifyServiceProvenance(req(), ANY)).toEqual({ ok: false, reason: 'missing' });
  });

  it.each([
    ['wrong audience', () => mint({ aud: 'otherapp' })],
    ['wrong issuer', () => mint({ iss: 'converge' })],
    ['expired', () => mint({ iat: nowSec() - 200, expiresIn: 10 })],
    ['caller key outside the service-key format', () => mint({ sub: 'Evil/../x' })],
    ['foreign signing key', () => jwt.sign({}, crypto.generateKeyPairSync('rsa', { modulusLength: 2048 }).privateKey, {
      algorithm: 'RS256', issuer: 'converge-gateway', audience: 'myapp', subject: 'converge_chat', expiresIn: 60,
    })],
  ])('rejects %s', (_label, make) => {
    const r = req(make());
    expect(verifyServiceProvenance(r, ANY)).toEqual({ ok: false, reason: 'invalid' });
    expect(r.callerService).toBeUndefined();
  });

  it('rejects a token older than 60 s even if the issuer set a long exp (maxAge)', () => {
    const token = mint({ iat: nowSec() - 120, expiresIn: 3600 });
    expect(verifyServiceProvenance(req(token), ANY)).toEqual({ ok: false, reason: 'invalid' });
  });

  it('rejects any token when SERVICE_KEY is not set', () => {
    vi.stubEnv('SERVICE_KEY', '');
    expect(verifyServiceProvenance(req(mint()), ANY)).toEqual({ ok: false, reason: 'invalid' });
  });

  it('accepts a token only once (jti replay protection)', () => {
    const token = mint();
    expect(verifyServiceProvenance(req(token), ANY).ok).toBe(true);
    expect(verifyServiceProvenance(req(token), ANY)).toEqual({ ok: false, reason: 'replayed' });
  });

  it('lets several guards in the SAME request see the same token', () => {
    const token = mint();
    const r = req(token);
    expect(verifyServiceProvenance(r, ANY).ok).toBe(true);
    expect(verifyServiceProvenance(r, ANY).ok).toBe(true);
    // ein anderer Request mit demselben Token bleibt ein Replay
    expect(verifyServiceProvenance(req(token), ANY)).toEqual({ ok: false, reason: 'replayed' });
  });

  it('rejects a token without jti (kernel before efa_kernel#106) with 401 semantics and warns once', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const r = req(mint({ jti: null }));
    expect(verifyServiceProvenance(r, ANY)).toEqual({ ok: false, reason: 'invalid' });
    expect(r.callerService).toBeUndefined();
    expect(verifyServiceProvenance(req(mint({ jti: null })), ANY)).toEqual({ ok: false, reason: 'invalid' });
    expect(warn).toHaveBeenCalledOnce();
    expect(provenanceReplayCacheSize()).toBe(0);
    warn.mockRestore();
  });

  it('rejects every token when no allowlist is given (fail-closed)', () => {
    const r = req(mint());
    r.callerService = 'stale';
    expect(verifyServiceProvenance(r, undefined as never)).toEqual({ ok: false, reason: 'misconfigured' });
    expect(verifyServiceProvenance(r, {} as never)).toEqual({ ok: false, reason: 'misconfigured' });
    expect(r.callerService).toBeUndefined();
    // Das Token ist dabei nicht verbraucht worden.
    expect(provenanceReplayCacheSize()).toBe(0);
  });

  it('accepts options built in a variable (ANY_SERVICE keeps its literal type)', () => {
    const opts = { allowedCallers: ANY_SERVICE };
    expect(typeof requireRegistryKey(opts)).toBe('function');
  });

  it('ANY_SERVICE lets every authenticated caller through', () => {
    expect(verifyServiceProvenance(req(mint({ sub: 'customer_app' })), { allowedCallers: ANY_SERVICE }))
      .toEqual({ ok: true, caller: 'customer_app' });
  });

  it('KERNEL_CALLER is the kernel service key', () => {
    expect(KERNEL_CALLER).toBe('converge_kernel');
  });

  it('applies allowedCallers and does not set callerService for a rejected caller', () => {
    const r = req(mint({ sub: 'customer_app' }));
    expect(verifyServiceProvenance(r, { allowedCallers: ['converge_chat'] }))
      .toEqual({ ok: false, reason: 'caller_not_allowed', caller: 'customer_app' });
    expect(r.callerService).toBeUndefined();
  });

  it('bounds the replay list: the oldest entries fall out, newer ones stay single-use', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    resetProvenanceReplayCache(3);
    const tokens = [1, 2, 3, 4].map((i) => mint({ jti: `j${i}` }));
    for (const t of tokens) expect(verifyServiceProvenance(req(t), ANY).ok).toBe(true);
    expect(provenanceReplayCacheSize()).toBe(3);
    expect(warn).toHaveBeenCalledOnce();
    // j1 ist verdrängt (bewusst in Kauf genommen), j4 weiterhin einmalig
    expect(verifyServiceProvenance(req(tokens[3]), ANY)).toEqual({ ok: false, reason: 'replayed' });
    warn.mockRestore();
  });

  it('sweeps expired entries (in expiry order) on a later request', () => {
    vi.useFakeTimers({ now: new Date('2026-10-21T10:00:00Z') });
    try {
      expect(verifyServiceProvenance(req(mint({ jti: 'old-1' })), ANY).ok).toBe(true);
      expect(verifyServiceProvenance(req(mint({ jti: 'old-2' })), ANY).ok).toBe(true);
      expect(provenanceReplayCacheSize()).toBe(2);
      vi.setSystemTime(new Date('2026-10-21T10:02:00Z'));
      expect(verifyServiceProvenance(req(mint({ jti: 'new-1' })), ANY).ok).toBe(true);
      expect(provenanceReplayCacheSize()).toBe(1);
    } finally {
      vi.useRealTimers();
    }
  });

  it('rejects a token with a malformed jti claim', () => {
    const token = jwt.sign({ jti: 42 }, privateKey, {
      algorithm: 'RS256', issuer: 'converge-gateway', audience: 'myapp', subject: 'converge_chat', expiresIn: 60,
    });
    expect(verifyServiceProvenance(req(token), ANY)).toEqual({ ok: false, reason: 'invalid' });
  });

  it('default cap is 20 000 entries', () => {
    expect(PROVENANCE_REPLAY_CACHE_MAX).toBe(20_000);
  });
});

describe('requireRegistryKey', () => {
  it('plain middleware without allowedCallers fails closed with 500 and logs once', () => {
    const err = vi.spyOn(console, 'error').mockImplementation(() => {});
    const legacy = requireRegistryKey as unknown as (q: AuthRequest, s: Response, n: () => void) => void;
    for (let i = 0; i < 2; i++) {
      const res = mockRes();
      const next = vi.fn();
      const r = req(mint({ sub: 'customer_app' }));
      const inert = legacy(r, res, next) as unknown as (() => void) | undefined;
      expect(typeof inert).toBe('function');
      inert?.(); // tut nichts, die 500 steht schon
      expect(next).not.toHaveBeenCalled();
      expect(res.status).toHaveBeenCalledWith(500);
      expect(res.json).toHaveBeenCalledWith({ error: 'Service guard misconfigured', code: 'allowed_callers_required' });
      expect(r.callerService).toBeUndefined();
    }
    expect(err).toHaveBeenCalledOnce();
    err.mockRestore();
  });

  it('throws at setup time without allowedCallers', () => {
    expect(() => requireRegistryKey({} as never)).toThrow(/allowedCallers fehlt/);
    expect(() => (requireRegistryKey as unknown as () => unknown)()).toThrow(/allowedCallers fehlt/);
  });

  // Kein Typtest für `router.use(requireRegistryKey)`: Express' Typen nehmen die
  // Funktion als Fehler-Handler `(err: any, …)` an, der Compiler fängt das nicht.
  // Deshalb der 500-Test oben und der Durchstich über Express unten.
  it('mounted bare on an Express router: 500 for every request', async () => {
    const err = vi.spyOn(console, 'error').mockImplementation(() => {});
    const app = express();
    const r = express.Router();
    r.use(requireRegistryKey);
    r.get('/x', (_q, s) => { s.json({ ok: true }); });
    app.use('/api/internal', r);
    const res = await request(app).get('/api/internal/x').set('X-Service-Token', mint());
    expect(res.status).toBe(500);
    expect(res.body).toEqual({ error: 'Service guard misconfigured', code: 'allowed_callers_required' });
    err.mockRestore();
  });

  it('with ANY_SERVICE: any authenticated service passes', () => {
    const next = vi.fn();
    const r = req(mint({ sub: 'customer_app' }));
    requireRegistryKey({ allowedCallers: ANY_SERVICE })(r, mockRes(), next);
    expect(next).toHaveBeenCalledOnce();
    expect(r.callerService).toBe('customer_app');
  });

  it('returns 401 for a token without jti', () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const res = mockRes();
    const next = vi.fn();
    requireRegistryKey({ allowedCallers: ['converge_chat'] })(req(mint({ jti: null })), res, next);
    expect(res.status).toHaveBeenCalledWith(401);
    expect(next).not.toHaveBeenCalled();
    vi.mocked(console.warn).mockRestore();
  });

  it('returns 401 without token', () => {
    const res = mockRes();
    const next = vi.fn();
    requireRegistryKey({ allowedCallers: ['converge_chat'] })(req(), res, next);
    expect(res.status).toHaveBeenCalledWith(401);
    expect(next).not.toHaveBeenCalled();
  });

  it('with allowedCallers: 200 for an allowed caller, 403 for any other', () => {
    const guard = requireRegistryKey({ allowedCallers: ['converge_chat', 'converge_kernel'] });
    const next = vi.fn();
    guard(req(mint({ sub: 'converge_chat' })), mockRes(), next);
    expect(next).toHaveBeenCalledOnce();

    const res = mockRes();
    const next2 = vi.fn();
    guard(req(mint({ sub: 'customer_app' })), res, next2);
    expect(res.status).toHaveBeenCalledWith(403);
    expect(res.json).toHaveBeenCalledWith({ error: 'Service caller not allowed' });
    expect(next2).not.toHaveBeenCalled();
  });

  it('returns 401 for a replayed token', () => {
    const guard = requireRegistryKey({ allowedCallers: ['converge_chat'] });
    const token = mint();
    guard(req(token), mockRes(), vi.fn());
    const res = mockRes();
    guard(req(token), res, vi.fn());
    expect(res.status).toHaveBeenCalledWith(401);
  });

  it('refuses an empty or malformed allowlist at setup time', () => {
    expect(() => requireRegistryKey({ allowedCallers: [] })).toThrow(/mindestens/);
    expect(() => requireRegistryKey({ allowedCallers: ['Not A Key'] })).toThrow(/ungültig/);
    expect(() => requireRegistryKey({ allowedCallers: ['*'] })).toThrow(/ungültig/);
  });

  it('works through two stacked routers on the same path (one token, two guards)', async () => {
    const app = express();
    const a = express.Router();
    a.use(requireRegistryKey({ allowedCallers: ANY_SERVICE }));
    a.get('/a', (_q, s) => { s.json({ from: 'a' }); });
    const b = express.Router();
    b.use(requireRegistryKey({ allowedCallers: ['converge_chat'] }));
    b.get('/b', (q, s) => { s.json({ from: 'b', caller: (q as AuthRequest).callerService }); });
    app.use('/api/internal', a);
    app.use('/api/internal', b);

    const res = await request(app).get('/api/internal/b').set('X-Service-Token', mint());
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ from: 'b', caller: 'converge_chat' });
  });
});

describe('requireInternalOrAuth', () => {
  it('plain middleware without allowedCallers fails closed with 500 (also for users)', () => {
    const err = vi.spyOn(console, 'error').mockImplementation(() => {});
    const legacy = requireInternalOrAuth as unknown as (q: AuthRequest, s: Response, n: () => void) => void;
    const res = mockRes();
    const next = vi.fn();
    legacy(req(mint({ sub: 'customer_app' })), res, next);
    expect(res.status).toHaveBeenCalledWith(500);
    expect(next).not.toHaveBeenCalled();
    err.mockRestore();
  });

  it('with allowedCallers: an allowed caller passes', () => {
    const next = vi.fn();
    requireInternalOrAuth({ allowedCallers: ['converge_chat'] })(req(mint()), mockRes(), next);
    expect(next).toHaveBeenCalledOnce();
  });

  it('with allowedCallers: a foreign caller without session gets 401 from the session check', () => {
    const guard = requireInternalOrAuth({ allowedCallers: ['converge_chat'] });
    const res = mockRes();
    const next = vi.fn();
    guard(req(mint({ sub: 'customer_app' })), res, next);
    expect(res.status).toHaveBeenCalledWith(401);
    expect(next).not.toHaveBeenCalled();
  });

  it('with allowedCallers: a foreign caller WITH a delegated user session passes as that user', async () => {
    const app = express();
    app.use(readCookies);
    app.get('/x', requireInternalOrAuth({ allowedCallers: ['converge_chat'] }), (q, s) => {
      const r = q as AuthRequest;
      s.json({ caller: r.callerService ?? null, user: r.user?.convergeId ?? null });
    });
    const session = jwt.sign(
      { sub: 'u1', convergeId: 'c1', name: 'n', email: null, tenant: 'default', kernelJti: 'kj', kernelIat: nowSec() - 5 },
      'provenance-test-secret-0123456789abcdef',
      { expiresIn: '1h' },
    );
    const res = await request(app)
      .get('/x')
      .set('X-Service-Token', mint({ sub: 'customer_app' }))
      .set('Cookie', `app_session=${session}`);
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ caller: null, user: 'c1' });
  });
});

describe('callerService after a rejected allowlist', () => {
  it('is removed again when a later, stricter guard rejects the caller', () => {
    const r = req(mint({ sub: 'customer_app' }));
    requireRegistryKey({ allowedCallers: ANY_SERVICE })(r, mockRes(), vi.fn());
    expect(r.callerService).toBe('customer_app');
    const res = mockRes();
    requireInternalOrAuth({ allowedCallers: ['converge_chat'] })(r, res, vi.fn());
    expect(r.callerService).toBeUndefined();
    expect(res.status).toHaveBeenCalledWith(401); // Benutzer-Weg ohne Sitzung
  });
});

describe('requireInternalOrAdminOrPermission', () => {
  it('lets an allowed service through without a permission lookup', () => {
    const next = vi.fn();
    requireInternalOrAdminOrPermission({ allowedCallers: ['converge_chat'] }, 'myapp.read')(req(mint()), mockRes(), next);
    expect(next).toHaveBeenCalledOnce();
    expect(getUserPermissionsMock).not.toHaveBeenCalled();
  });

  it('refuses options anywhere but in first position', () => {
    expect(() => requireInternalOrAdminOrPermission({ allowedCallers: ['converge_chat'] }, 'myapp.read', {} as never)).toThrow(/erstes Argument/);
  });

  it('throws at setup time for the old form with permission keys only', () => {
    // @ts-expect-error -- seit 2.0 stehen die Optionen immer an erster Stelle
    expect(() => requireInternalOrAdminOrPermission('myapp.read', 'myapp.write')).toThrow(/erstes Argument muss \{ allowedCallers \}/);
    expect(() => requireInternalOrAdminOrPermission({} as never, 'myapp.read')).toThrow(/allowedCallers fehlt/);
  });

  it('mounted bare as middleware: 500 allowed_callers_required instead of passing', () => {
    const err = vi.spyOn(console, 'error').mockImplementation(() => {});
    const legacy = requireInternalOrAdminOrPermission as unknown as (q: AuthRequest, s: Response, n: () => void) => void;
    const res = mockRes();
    const next = vi.fn();
    legacy(req(mint()), res, next);
    expect(res.status).toHaveBeenCalledWith(500);
    expect(res.json).toHaveBeenCalledWith({ error: 'Service guard misconfigured', code: 'allowed_callers_required' });
    expect(next).not.toHaveBeenCalled();
    expect(err).toHaveBeenCalledOnce();
    err.mockRestore();
  });

  it('with ANY_SERVICE: any authenticated service passes without a permission lookup', () => {
    const next = vi.fn();
    requireInternalOrAdminOrPermission({ allowedCallers: ANY_SERVICE }, 'myapp.read')(req(mint({ sub: 'customer_app' })), mockRes(), next);
    expect(next).toHaveBeenCalledOnce();
    expect(getUserPermissionsMock).not.toHaveBeenCalled();
  });

  it('a foreign service falls back to the user check (no session → 401)', () => {
    const res = mockRes();
    const next = vi.fn();
    requireInternalOrAdminOrPermission({ allowedCallers: ['converge_chat'] }, 'myapp.read')(
      req(mint({ sub: 'customer_app' })), res, next,
    );
    expect(res.status).toHaveBeenCalledWith(401);
    expect(next).not.toHaveBeenCalled();
  });
});
