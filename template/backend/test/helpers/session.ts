import { AsyncLocalStorage } from 'node:async_hooks';
import jwt from 'jsonwebtoken';
import { makeSessionPayload, nextUuid } from '../factories';

/**
 * Angemeldete Anfragen in Routentests. Spielt den Kernel für `requireAuth` (Sitzung aktiv?) und
 * für die Rechteprüfung (welche Permissions?), alles andere geht an das übrige `fetch`, also auch
 * an `mockHttp`.
 *
 * WICHTIG: als ERSTEN Import des Tests einsetzen, vor den Routen. Das SDK merkt sich `fetch` und
 * `CONVERGE_GATEWAY_URL` beim Laden, spätere Ersetzungen (auch die von `mockHttp`) sieht es nicht.
 *
 *   import { loginAs } from '../../../test/helpers/session';
 *   import itemsRouter from '../../routes/items';
 *
 *   const chef = loginAs({ permissions: ['efa_myapp.admin'] });
 *   await request(app).get('/api/items').set('Cookie', chef.cookie);
 */
const GATEWAY = 'http://kernel.test';
process.env.CONVERGE_GATEWAY_URL = GATEWAY;
process.env.APP_SESSION_SECRET ??= 'test-session-secret-0123456789abcdef';

const permissionsOf = new Map<string, string[]>();
const revoked = new Set<string>();

const realFetch = globalThis.fetch;
/** Gesetzt, solange `mockHttp` eine Anfrage von hier bearbeitet. Lässt es sie durch, kommt sie zurück und muss ins Netz. */
const forwarded = new AsyncLocalStorage<true>();
const kernelFetch: typeof fetch = async (input, init) => {
  const url = new URL(input instanceof Request ? input.url : String(input));
  if (url.origin !== GATEWAY) {
    if (globalThis.fetch === kernelFetch || forwarded.getStore()) return realFetch(input, init);
    return forwarded.run(true, () => globalThis.fetch(input, init));
  }
  const session = /\/api\/internal\/sessions\/([^/]+)\/status$/.exec(url.pathname);
  if (session) return Response.json({ active: !revoked.has(decodeURIComponent(session[1])) });
  const user = /\/api\/internal\/users\/([^/]+)\/permissions$/.exec(url.pathname);
  if (user) return Response.json({ keys: permissionsOf.get(decodeURIComponent(user[1])) ?? [] });
  throw new Error(`test/helpers/session.ts: Kernel-Aufruf ohne Antwort: ${url.pathname}`);
};
globalThis.fetch = kernelFetch;

export interface TestLogin {
  /** Fertiger Wert für `.set('Cookie', …)`. */
  cookie: string;
  /** ID in `app_users` (= `req.user.sub`). Bei Fremdschlüsseln vorher als Zeile anlegen. */
  userId: string;
  /** Converge-Benutzer-ID (= `req.user.convergeId`). */
  convergeId: string;
  /** Beendet die Sitzung wie ein Logout im Kernel. Vor der ersten Anfrage aufrufen, das SDK merkt sich „aktiv“ 30 s. */
  revoke(): void;
}

export function loginAs({ permissions = [], userId = nextUuid(), convergeId = nextUuid() }: {
  permissions?: string[]; userId?: string; convergeId?: string;
} = {}): TestLogin {
  permissionsOf.set(convergeId, permissions);
  const session = makeSessionPayload({ sub: userId, convergeId });
  const token = jwt.sign(session, process.env.APP_SESSION_SECRET!, { algorithm: 'HS256', expiresIn: '1h' });
  const name = process.env.APP_SESSION_COOKIE_NAME || 'app_session';
  return { cookie: `${name}=${token}`, userId, convergeId, revoke: () => void revoked.add(session.kernelJti!) };
}
