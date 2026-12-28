import type { NextFunction, Request, Response } from 'express';

/**
 * CORS mit Zugangsdaten, eigener Ersatz für das Paket `cors`. Die App läuft auf der Origin der
 * Plattform, im Normalfall braucht also keine andere Seite Zugriff: Datei so lassen.
 *
 *   - `CORS_ORIGINS` (Komma-Liste, exakter Vergleich): diese Origins dürfen die API mit der
 *     Sitzung aufrufen. Jede andere Origin endet als Fehler, bevor eine Route läuft.
 *   - Ohne `CORS_ORIGINS` in Produktion: keine CORS-Header, der Browser sperrt fremde Seiten aus.
 *   - Ohne `CORS_ORIGINS` in der Entwicklung: nur dieser Rechner (localhost, 127.0.0.1). Andere
 *     Origins bekommen keinen Header, die Anfrage selbst läuft weiter.
 *
 * Nie jede Origin spiegeln: Zusammen mit den Zugangsdaten gäbe das jeder Website die Sitzung.
 */
const METHODS = 'GET,HEAD,PUT,PATCH,POST,DELETE';
const LOOPBACK = /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/;

export function corsFromEnv(env: NodeJS.ProcessEnv = process.env) {
  const list = env.CORS_ORIGINS?.split(',').map((o) => o.trim()).filter(Boolean) ?? [];
  const production = env.NODE_ENV === 'production';
  if (list.length === 0 && production) {
    console.warn(JSON.stringify({ level: 'warn', msg: 'CORS_ORIGINS nicht gesetzt — Cross-Origin-Credentials in Produktion deaktiviert.' }));
  }

  return (req: Request, res: Response, next: NextFunction): void => {
    if (list.length === 0 && production) return next();
    res.vary('Origin');
    const origin = req.headers.origin;
    const allowed = origin !== undefined && (list.length > 0 ? list.includes(origin) : LOOPBACK.test(origin));
    if (origin !== undefined && !allowed) return list.length > 0 ? next(new Error('CORS-Origin nicht erlaubt')) : next();
    if (allowed) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Access-Control-Allow-Credentials', 'true');
    }
    if (!allowed || req.method !== 'OPTIONS' || !req.headers['access-control-request-method']) return next();

    // Preflight: hier beantwortet, die Routen sehen ihn nicht.
    res.vary('Access-Control-Request-Headers');
    res.setHeader('Access-Control-Allow-Methods', METHODS);
    const wanted = req.headers['access-control-request-headers'];
    if (wanted) res.setHeader('Access-Control-Allow-Headers', wanted);
    res.status(204).end();
  };
}
