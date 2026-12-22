import { useCallback } from 'react';
import { useSearchParams } from 'react-router-dom';

/**
 * Reiter und Filter einer Seite in der Adresse (`?tab=angebote`, `?umfang=alle`), damit Browser-Zurück und
 * das Aktualisieren des Browserfensters genau dort landen, wo man war. Dafür muss `App.tsx` Pfad UND
 * `location.search` melden: `notifyRouteChange(location.pathname + location.search)`.
 *
 *   const [tab, setTab] = useUrlState('tab', 'ueberblick', ['ueberblick', 'termine'] as const);
 *
 * Gesetzt wird mit `replace`: ein Reiterwechsel ist kein eigener Schritt im Verlauf. Der Standardwert steht
 * nicht in der Adresse; ein unbekannter Wert (altes Lesezeichen, Tippfehler) gilt als Standard. Keine
 * personenbezogenen Daten hineinschreiben, die Adresse wird geteilt.
 */
export function useUrlState<T extends string>(key: string, fallback: T, allowed: readonly T[]): [T, (value: T) => void] {
  const [params, setParams] = useSearchParams();
  const raw = params.get(key);
  const value = raw !== null && (allowed as readonly string[]).includes(raw) ? (raw as T) : fallback;
  const set = useCallback((next: T) => {
    setParams((prev) => {
      const p = new URLSearchParams(prev);
      if (next === fallback) p.delete(key); else p.set(key, next);
      return p;
    }, { replace: true });
  }, [key, fallback, setParams]);
  return [value, set];
}
