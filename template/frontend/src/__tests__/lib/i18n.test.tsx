import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, render, screen } from '@testing-library/react';
import { useEffect } from 'react';
import { createI18n, I18nProvider, useTranslation, type Dictionary } from '../../lib/i18n';

const de: Dictionary = {
  gruss: 'Hallo {{name}}', nur: 'nur deutsch', leer: '',
  tag_one: '{{ count }} Tag', tag_other: '{{count}} Tage', schlicht: '{{count}} Stück',
  a: { b: { c: 'tief' } },
};
const en: Dictionary = { gruss: 'Hello {{name}}', leer: '', tag_one: '{{count}} day', tag_other: '{{count}} days' };

describe('t', () => {
  const { t } = createI18n('de', { de, en });

  it('löst Schlüssel auf und setzt Platzhalter ein', () => {
    expect(t('a.b.c')).toBe('tief');
    expect(t('leer')).toBe('');
    expect(t('gruss', { name: '<b>$& {{name}}' })).toBe('Hallo <b>$& {{name}}');
    expect(t('gruss', { name: 0 })).toBe('Hallo 0');
    expect(t('gruss', { name: undefined })).toBe('Hallo ');
    expect(t('gruss', { andere: 1 })).toBe('Hallo {{name}}');
  });

  it('liefert bei fehlendem Text die Vorgabe oder den Schlüssel', () => {
    expect(t('gibt.es.nicht')).toBe('gibt.es.nicht');
    expect(t('a.b')).toBe('a.b');
    expect(t('gibt.es.nicht', 'Vorgabe')).toBe('Vorgabe');
    expect(t('nur', 'Vorgabe')).toBe('nur deutsch');
  });

  it('wählt Ein- und Mehrzahl', () => {
    expect([0, 1, 2].map((count) => t('tag', { count }))).toEqual(['0 Tage', '1 Tag', '2 Tage']);
    expect(t('schlicht', { count: 1 })).toBe('1 Stück');
    expect(t('tag', { count: '1' })).toBe('tag');
  });

  it('fällt je Text auf Deutsch zurück und liest regionale Sprachen als Grundsprache', () => {
    const us = createI18n('en-US', { de, en });
    expect([us.t('gruss', { name: 'x' }), us.t('nur'), us.language]).toEqual(['Hello x', 'nur deutsch', 'en-US']);
    expect(createI18n('fr', { de, en }).t('tag', { count: 1 })).toBe('1 Tag');
  });
});

describe('changeLanguage', () => {
  beforeEach(() => { vi.spyOn(console, 'error').mockImplementation(() => {}); });
  afterEach(() => { vi.restoreAllMocks(); });

  it('lädt Sprache und Rückfall einmal und schaltet erst danach um', async () => {
    const load = vi.fn(async (lang: string) => (lang === 'en' ? en : de));
    const i18n = createI18n('de', {}, load);
    expect(i18n.t('nur')).toBe('nur');
    const pending = i18n.changeLanguage('en');
    expect(i18n.language).toBe('de');
    await pending;
    expect([i18n.language, i18n.t('gruss', { name: 'x' }), i18n.t('nur')]).toEqual(['en', 'Hello x', 'nur deutsch']);
    await i18n.changeLanguage('de');
    expect(load.mock.calls.map(([lang]) => lang).sort()).toEqual(['de', 'en']);
  });

  it('bleibt beim letzten Aufruf, auch wenn ein früherer später fertig wird', async () => {
    let finish: (d: Dictionary) => void = () => {};
    const i18n = createI18n('de', { de }, () => new Promise((r) => { finish = r; }));
    const slow = i18n.changeLanguage('en');
    await i18n.changeLanguage('de');
    finish(en);
    await slow;
    expect(i18n.language).toBe('de');
  });

  it('zeigt Deutsch, wenn die Sprache nicht ladbar ist, und versucht es beim nächsten Mal neu', async () => {
    const load = vi.fn<(lang: string) => Promise<Dictionary>>().mockRejectedValueOnce(new Error('offline')).mockResolvedValue(en);
    const i18n = createI18n('de', { de }, load);
    await i18n.changeLanguage('en');
    expect([i18n.language, i18n.t('gruss', { name: 'x' })]).toEqual(['en', 'Hallo x']);
    expect(console.error).toHaveBeenCalledOnce();
    await i18n.changeLanguage('en');
    expect(i18n.t('gruss', { name: 'x' })).toBe('Hello x');
  });
});

describe('useTranslation', () => {
  it('rendert bei einem Wechsel neu und hält `t` sonst stabil', async () => {
    const i18n = createI18n('de', { de, en });
    const effect = vi.fn();
    function Probe({ n }: { n: number }) {
      const { t, i18n: { language } } = useTranslation();
      useEffect(() => { effect(); }, [t]);
      return <p>{language}: {t('gruss', { name: n })}</p>;
    }
    const ui = (n: number) => <I18nProvider i18n={i18n}><Probe n={n} /></I18nProvider>;
    const { rerender, unmount } = render(ui(1));
    rerender(ui(2));
    expect(screen.getByText('de: Hallo 2')).toBeTruthy();
    expect(effect).toHaveBeenCalledTimes(1);
    await act(() => i18n.changeLanguage('en'));
    expect(screen.getByText('en: Hello 2')).toBeTruthy();
    expect(effect).toHaveBeenCalledTimes(2);
    unmount();
    await i18n.changeLanguage('de'); // kein Abnehmer mehr, kein Fehler
  });

  it('trennt zwei Textsätze voneinander', () => {
    const Probe = () => <span>{useTranslation().t('x')}</span>;
    const { container } = render(
      <I18nProvider i18n={createI18n('de', { de: { x: 'Kernel' } })}>
        <Probe /><I18nProvider i18n={createI18n('de', { de: { x: 'Zugriff' } })}><Probe /></I18nProvider>
      </I18nProvider>,
    );
    expect(container.textContent).toBe('KernelZugriff');
  });

  it('zeigt ohne Provider die Schlüssel', () => {
    const Probe = () => <span>{useTranslation().t('x.y')}</span>;
    expect(render(<Probe />).container.textContent).toBe('x.y');
  });
});
