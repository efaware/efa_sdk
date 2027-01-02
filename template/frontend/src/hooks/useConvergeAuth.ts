import { useState, useEffect } from 'react';
import { AppUser, ConvergeTheme, DEV_THEME } from '../types';
import { setApiBase } from '../convergeApi';
import { subscribeConvergeAuth } from '@efa-one/sdk/frontend/ipc';

/** Service-Key-Kontrakt (siehe CLAUDE.md „Naming-Konventionen"). */
const SERVICE_KEY_RE = /^[a-z][a-z0-9_]{1,63}$/;

/**
 * Pfad, unter dem die App gerade läuft (`/apps/<serviceKey>` hinter dem Kernel-Gateway), sonst null.
 * Er bestimmt, wohin das Plattform-Token geht. Der serviceKey aus der Nachricht reicht dafür nicht:
 * ein falscher Wert schickte das Token sonst an das Backend einer anderen App.
 */
export function ownApiBase(pathname: string): string | null {
  const m = pathname.match(/^(\/apps\/[a-z][a-z0-9_]{1,63})(?:\/|$)/);
  return m ? m[1] : null;
}

interface ConvergeAuthState {
  user: AppUser | null;
  theme: ConvergeTheme | null;
  isReady: boolean;
  error: string | null;
}

/**
 * Applies Converge theme colors as CSS custom properties on <html>.
 * Same property names as Converge's own applyTheme() – apps use --color-primary etc.
 */
function applyThemeColors(theme: ConvergeTheme): void {
  const root = document.documentElement;
  const c = theme.colors;
  root.style.setProperty('--color-primary', c.primary);
  root.style.setProperty('--color-primary-hover', c.primaryHover);
  root.style.setProperty('--color-secondary', c.secondary);
  root.style.setProperty('--color-background', c.background);
  root.style.setProperty('--color-surface', c.surface);
  root.style.setProperty('--color-surface-raised', c.surfaceRaised);
  root.style.setProperty('--color-border', c.border);
  root.style.setProperty('--color-text-primary', c.textPrimary);
  root.style.setProperty('--color-text-secondary', c.textSecondary);
  root.style.setProperty('--color-text-muted', c.textMuted);
  root.style.setProperty('--color-success', c.success);
  root.style.setProperty('--color-warning', c.warning);
  root.style.setProperty('--color-danger', c.danger);
  root.style.setProperty('--color-header-bg',           c.headerBg ?? c.surface);
  root.style.setProperty('--color-header-text',         c.headerText ?? c.textPrimary);
  root.style.setProperty('--color-header-button-hover', c.headerButtonHover ?? 'rgba(0,0,0,0.05)');
  root.setAttribute('data-theme', theme.mode);
  if (theme.mode === 'dark') {
    root.classList.add('dark');
  } else {
    root.classList.remove('dark');
  }
}

/**
 * Exchanges a Converge JWT for an httpOnly app_session cookie.
 * apiBase is the gateway path prefix (e.g. "/apps/converge_zbv") or "" for local dev.
 *
 * Permissions stehen NICHT im JWT — werden vom Kernel live geladen und in den
 * AppUser gemerged.
 */
async function exchangeToken(token: string, apiBase: string): Promise<AppUser> {
  const res = await fetch(`${apiBase}/api/auth/exchange`, {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ token }),
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({})) as { error?: string };
    throw new Error(body.error ?? `Exchange failed (${res.status})`);
  }
  const data = await res.json() as { user: AppUser };
  const permissions = await fetchUserPermissions(apiBase).catch(() => [] as string[]);
  return { ...data.user, permissions };
}

/**
 * Lädt die Permissions des aktuell eingeloggten Users live vom App-Backend.
 * Das App-Backend ruft dafür intern converge_access auf — Apps sehen dadurch
 * immer die aktuellen Permissions (kein 8h-Lag durch JWT-Caching).
 */
export async function fetchUserPermissions(apiBase: string = ''): Promise<string[]> {
  const res = await fetch(`${apiBase}/api/auth/permissions`, { credentials: 'include' });
  if (!res.ok) return [];
  const data = await res.json() as { keys?: string[] };
  return data.keys ?? [];
}

/** Kam vom Kernel gar kein Token (SDK-Timeout): statt eines endlosen Ladekreises. */
export const AUTH_TIMEOUT_ERROR = 'Keine Anmeldung von der Plattform erhalten. Bitte die Seite neu laden.';

/**
 * useConvergeAuth – the main auth hook for Converge-integrated apps.
 *
 * Embedded in Converge:
 *   Asks the kernel for the token (CONVERGE_AUTH_REQUEST) once listening and accepts
 *   its CONVERGE_AUTH push → exchanges JWT → sets cookie.
 *   The exchange goes to the gateway path the app itself runs under
 *   (/apps/{serviceKey}/api/auth/exchange). `serviceKey` from the message only
 *   counts when there is no gateway path in the URL.
 *
 * Local dev (not embedded, ENVIRONMENT=development in backend):
 *   Probes /dev/token at runtime → 200 means dev mode, 404 means production.
 *   No build-time env var needed – set ENVIRONMENT=development in .env.
 *
 * Returns { user, theme, isReady } – no token in state (XSS-safe).
 */
export function useConvergeAuth(): ConvergeAuthState {
  const [state, setState] = useState<ConvergeAuthState>({
    user: null,
    theme: null,
    isReady: false,
    error: null,
  });

  useEffect(() => {
    const isEmbedded = window.self !== window.top;

    async function handleToken(token: string, theme: ConvergeTheme | null, apiBase: string): Promise<boolean> {
      try {
        const user = await exchangeToken(token, apiBase);
        const resolvedTheme = theme ?? DEV_THEME;
        applyThemeColors(resolvedTheme);
        setState({ user, theme: resolvedTheme, isReady: true, error: null });
        return true;
      } catch (err) {
        setState({ user: null, theme: null, isReady: true, error: String(err) });
        return false;
      }
    }

    if (isEmbedded) {
      // Die App fragt das Token selbst an, sobald ihr Listener steht. Der Push des Kernels allein
      // reicht nicht: lädt er den Rahmen nach (z. B. nach der Sperrseite), kommt er, bevor React läuft.
      // Das SDK prüft die Herkunft (nur der einbettende Kernel-Frame, sonst Session-Fixation),
      // ignoriert Duplikate und lässt nach einem gescheiterten Tausch die nächste Nachricht zu.
      return subscribeConvergeAuth<ConvergeTheme>({
        onAuth: async ({ token, theme, serviceKey }) => {
          // serviceKey geht in einen fetch-Pfad → Format erzwingen (Defense-in-Depth).
          if (serviceKey !== undefined && !SERVICE_KEY_RE.test(serviceKey)) return false;
          // Der eigene Pfad gewinnt; der serviceKey aus der Nachricht zählt nur ohne Gateway davor.
          const apiBase = ownApiBase(window.location.pathname) ?? (serviceKey ? `/apps/${serviceKey}` : '');
          setApiBase(apiBase);
          return handleToken(token, theme ?? null, apiBase);
        },
        onTimeout: () => {
          setState((prev) => (prev.isReady ? prev : { user: null, theme: null, isReady: true, error: AUTH_TIMEOUT_ERROR }));
        },
      });
    } else {
      // Standalone aufgerufen. Sind wir unter dem Kernel-Gateway (/apps/<sk>/…),
      // ist das die rohe iframe-URL, die jemand direkt geöffnet hat (Rechtsklick
      // „Frame in neuem Tab", geleakte/gebookmarkte Innen-URL). Auf den Kernel-
      // Deeplink umleiten, damit die App eingebettet + authentifiziert lädt statt
      // am Standalone-Auth-Probe (HTML statt JSON) zu scheitern.
      const gw = window.location.pathname.match(/^\/apps\/([a-z][a-z0-9_]{1,63})\//);
      if (gw && window.top) {
        const inner = window.location.hash.replace(/^#/, '');
        window.top.location.replace(`/#/app/${gw[1]}${inner}`);
        return;
      }
      // Not embedded – probe /dev/token. Backend serves this only when ENVIRONMENT=development.
      // 404 means production mode (route disabled), 200 means dev mode (use mock JWT).
      fetch('/dev/token')
        .then(async (r) => {
          if (!r.ok) {
            setState({ user: null, theme: null, isReady: true, error: 'Not running in Converge or dev mode' });
            return;
          }
          const data = await r.json() as { token: string };
          await handleToken(data.token, null, '');
        })
        .catch((err) => {
          setState({ user: null, theme: null, isReady: true, error: String(err) });
        });
    }
  }, []);

  return state;
}
