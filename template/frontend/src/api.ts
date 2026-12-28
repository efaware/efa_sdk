import { getApiBase } from './convergeApi';

/** Fehlerantwort des Backends. `status` unterscheidet z. B. 404 (gibt es nicht) von anderen Fehlern. */
export class ApiError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

/**
 * apiFetch – authenticated fetch to the app's own backend.
 *
 * Automatically prepends the Converge gateway base path (e.g. "/apps/converge_zbv")
 * so callers just pass "/api/..." paths. In local dev mode the prefix is empty.
 *
 * Auth is handled via the httpOnly app_session cookie (set by /api/auth/exchange).
 * No Authorization header needed – credentials: 'include' sends the cookie automatically.
 *
 * Resolves to undefined for 204 (typical for DELETE), throws ApiError for every error status.
 */
export async function apiFetch<T = unknown>(
  path: string,
  options?: RequestInit,
): Promise<T> {
  const isFormData = options?.body instanceof FormData;
  const url = `${getApiBase()}${path}`;
  const res = await fetch(url, {
    ...options,
    credentials: 'include',
    headers: {
      ...(isFormData ? {} : { 'Content-Type': 'application/json' }),
      ...(options?.headers ?? {}),
    },
  });

  if (!res.ok) {
    let message = `API error ${res.status}`;
    try {
      const body = await res.json() as { error?: string };
      if (body.error) message = body.error;
    } catch {
      // ignore parse errors
    }
    throw new ApiError(res.status, message);
  }

  if (res.status === 204) return undefined as T;
  return res.json() as Promise<T>;
}

// ─── View Preferences (Persistenz der DataTable-Ansicht) ─────────────────────
//
// Die DataTable aus `@efa-one/sdk/frontend/ui` persistiert Spalten/Sort/Filter
// über einen injizierten Adapter — KEINE eigenen Helper mehr hier. Verwendung:
//
//   import { DataTable } from '@efa-one/sdk/frontend/ui';
//   import { createViewPreferencesClient } from '@efa-one/sdk/frontend/viewPreferences';
//   import { getApiBase } from './convergeApi';
//   // einmal erzeugen (stabil halten, nicht pro Render):
//   const viewPrefs = createViewPreferencesClient({ apiBase: getApiBase });
//   <DataTable persistence={viewPrefs} listId="items.list" … />
//
// Das Backend dafür liegt bei: `backend/src/routes/viewPreferences.ts` und die Tabelle
// `view_preferences` (siehe CLAUDE.md „Listen-Verhalten").
// Ohne `persistence`-Prop läuft die DataTable rein In-Memory.
