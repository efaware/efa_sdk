import { createContext, useContext, useSyncExternalStore, type ReactNode } from 'react';

/**
 * Übersetzungen ohne Zusatzpaket: `t('bereich.schluessel', { name })` mit Platzhaltern
 * `{{name}}`, Ein- und Mehrzahl über `count` (`…_one`/`…_other`), Rückfall auf Deutsch
 * und Sprachwechsel zur Laufzeit. Fehlt ein Text überall, steht der Schlüssel da.
 *
 * Platzhalter-Werte werden nicht escaped — React zeigt sie als Text.
 */
export type Dictionary = { [key: string]: string | Dictionary };
/** Werte für Platzhalter, oder ein Vorgabetext für einen fehlenden Schlüssel. */
type Options = Record<string, unknown> | string;
export type Translate = (key: string, options?: Options) => string;

export interface I18n {
  /** Eingestellte Sprache, wie übergeben (`en-US` bleibt `en-US`, gelesen wird `en`). */
  readonly language: string;
  /** Lädt bei Bedarf die Texte und schaltet dann um; der letzte Aufruf gewinnt. Wirft nie. */
  changeLanguage(language: string): Promise<void>;
  /** Neue Funktion genau dann, wenn sich Sprache oder Texte ändern (taugt als Effekt-Abhängigkeit). */
  readonly t: Translate;
  subscribe(listener: () => void): () => void;
}

const FALLBACK = 'de';
const baseOf = (language: string) => language.split('-')[0];

function flatten(dictionary: Dictionary, prefix = '', out = new Map<string, string>()): Map<string, string> {
  for (const [key, value] of Object.entries(dictionary)) {
    if (typeof value === 'string') out.set(prefix + key, value);
    else flatten(value, `${prefix}${key}.`, out);
  }
  return out;
}

/** Ein Platzhalter ohne übergebenen Wert bleibt stehen, `undefined`/`null` wird leer. */
function interpolate(text: string, values: Record<string, unknown>): string {
  return text.replace(/\{\{\s*(\w+)\s*\}\}/g, (placeholder, name: string) =>
    name in values ? String(values[name] ?? '') : placeholder);
}

/**
 * @param dictionaries Texte, die schon da sind, je Sprache
 * @param load holt die Texte einer weiteren Sprache
 */
export function createI18n(language: string, dictionaries: Record<string, Dictionary> = {}, load?: (language: string) => Promise<Dictionary>): I18n {
  const texts = new Map(Object.entries(dictionaries).map(([lang, d]) => [lang, flatten(d)]));
  const listeners = new Set<() => void>();
  let latestCall = 0;

  const translator = (current: string): Translate => (key, options = {}) => {
    const values = typeof options === 'string' ? {} : options;
    for (const lang of [baseOf(current), FALLBACK]) {
      const entries = texts.get(lang);
      const plural = typeof values.count === 'number' ? entries?.get(`${key}_${new Intl.PluralRules(lang).select(values.count)}`) : undefined;
      const text = plural ?? entries?.get(key);
      if (text !== undefined) return interpolate(text, values);
    }
    return typeof options === 'string' ? options : key;
  };

  const ensureLoaded = async (lang: string) => {
    if (texts.has(lang) || !load) return;
    try {
      texts.set(lang, flatten(await load(lang)));
    } catch (err) {
      console.error(`Texte für „${lang}“ nicht geladen`, err);
    }
  };

  let currentLanguage = language;
  let t = translator(language);
  return {
    get language() { return currentLanguage; },
    get t() { return t; },
    async changeLanguage(next) {
      const call = ++latestCall;
      await Promise.all([...new Set([baseOf(next), FALLBACK])].map(ensureLoaded));
      if (call !== latestCall) return;
      currentLanguage = next;
      t = translator(next);
      listeners.forEach((listener) => listener());
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
  };
}

/** Ohne Provider (einzeln gerenderte Komponente im Test) liefert `t` die Schlüssel. */
const I18nContext = createContext(createI18n(FALLBACK));

export function I18nProvider({ i18n, children }: { i18n: I18n; children: ReactNode }) {
  return <I18nContext value={i18n}>{children}</I18nContext>;
}

export function useTranslation(): { t: Translate; i18n: I18n } {
  const i18n = useContext(I18nContext);
  return { t: useSyncExternalStore(i18n.subscribe, () => i18n.t), i18n };
}
