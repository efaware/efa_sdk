import type { NextFunction, Request, Response } from 'express';

/**
 * Letzte Middleware in `src/index.ts`: Fehler aus Routen und Body-Parsern als JSON `{ error }`.
 * Ohne sie antwortet Express mit einer HTML-Seite, und die Oberfläche zeigt nur „API error 413“.
 *
 * Fachliche Fehler beantwortet weiter die Route selbst (`res.status(409).json({ error: '…' })`).
 * Einzelheiten stehen nur im Log, nie in der Antwort.
 */
const TEXT: Record<number, string> = {
  400: 'Die Anfrage ist ungültig.',
  404: 'Nicht gefunden.',
  413: 'Die Daten sind zu groß.',
};

function statusOf(err: unknown): number {
  const status = (err as { status?: unknown } | null)?.status;
  return typeof status === 'number' && status >= 400 && status < 600 ? status : 500;
}

export function jsonErrors(err: unknown, req: Request, res: Response, next: NextFunction): void {
  // Antwort läuft schon (Stream, Download): Express bricht die Verbindung ab.
  if (res.headersSent) return next(err);
  const status = statusOf(err);
  const level = status >= 500 ? 'error' : 'warn';
  const stack = err instanceof Error ? err.stack : undefined;
  console[level](JSON.stringify({ level, msg: 'Request failed', status, method: req.method, path: req.path, err: String(err), stack }));
  res.status(status).json({ error: TEXT[status] ?? (status < 500 ? 'Die Anfrage ist nicht möglich.' : 'Interner Fehler.') });
}
