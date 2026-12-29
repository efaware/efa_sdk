import { describe, it, expect, vi } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { hasOverflowRight } from '../src/frontend/ui/overflow';
import { hasModifier } from '../src/frontend/ui/roving';
import { SegmentedControl } from '../src/frontend/ui/SegmentedControl';
import { Tabs, TabPanel, nextTabKey, tabIdPrefix, tabId, tabPanelId, type TabItem } from '../src/frontend/ui/Tabs';

/** Reiterleiste für Detailseiten: ARIA-Verknüpfung, Tastatur, Badges, Test-Markierungen. */
const ITEMS: TabItem<'docs' | 'sources' | 'settings' | 'log'>[] = [
  { key: 'docs', label: 'Dokumente', badge: 9 },
  { key: 'sources', label: 'Quellen', badge: 2, badgeTone: 'danger' },
  { key: 'settings', label: 'Einstellungen', disabled: true },
  { key: 'log', label: 'Protokoll' },
];

function render(value: 'docs' | 'sources' | 'settings' | 'log' = 'docs', extra: Record<string, unknown> = {}) {
  return renderToStaticMarkup(createElement(Tabs, { items: ITEMS, value, onChange: () => {}, ariaLabel: 'Silo', ...extra } as never));
}

describe('Tabs', () => {
  it('tablist mit Namen, je Reiter role=tab, aktiver mit aria-selected und tabIndex 0', () => {
    const html = render('sources');
    expect(html).toContain('role="tablist"');
    expect(html).toContain('aria-label="Silo"');
    expect(html.match(/role="tab"/g)?.length).toBe(4);
    expect(html).toMatch(/aria-selected="true"[^>]*tabindex="0"[^>]*data-efa-tab="sources"/);
    expect(html).toMatch(/aria-selected="false"[^>]*tabindex="-1"[^>]*data-efa-tab="docs"/);
  });

  it('Reiter und Panel verweisen aufeinander, Präfix aus dem Namen', () => {
    const html = render();
    expect(html).toContain(`id="${tabId('efa-tabs-silo', 'docs')}"`);
    expect(html).toContain(`aria-controls="${tabPanelId('efa-tabs-silo', 'docs')}"`);
    expect(html).toContain('data-efa-tabs="efa-tabs-silo"');
    expect(render('docs', { idPrefix: 'x' })).toContain('id="x-tab-docs"');
  });

  it('Badges: Zahl im Reiter, Fehlerton rot, gesperrter Reiter disabled', () => {
    const html = render();
    expect(html).toMatch(/Dokumente<span[^>]*>9<\/span>/);
    expect(html).toMatch(/bg-\[var\(--color-danger\)\][^>]*>2<\/span>/);
    expect(html).toMatch(/disabled=""[^>]*data-efa-tab="settings"/);
  });

  it('hasError zeigt einen beschrifteten Punkt nur an diesem Reiter', () => {
    const html = renderToStaticMarkup(createElement(Tabs, { items: [{ key: 'a', label: 'A' }, { key: 'b', label: 'B', hasError: true }], value: 'a', onChange: () => {}, ariaLabel: 'X' } as never));
    expect(html.match(/enthält einen Fehler/g)).toHaveLength(1);
    expect(html).toMatch(/B<span[^>]*aria-label="enthält einen Fehler"/);
  });

  it('Icon wird vor dem Text gerendert', () => {
    const Icon = (p: Record<string, unknown>) => createElement('svg', { 'data-icon': 'x', ...p });
    const html = renderToStaticMarkup(createElement(Tabs, { items: [{ key: 'a', label: 'A', icon: Icon }], value: 'a', onChange: () => {}, ariaLabel: 'X' } as never));
    expect(html).toMatch(/<svg data-icon="x"[^>]*aria-hidden="true"[^>]*><\/svg>A/);
  });
});

describe('tabIdPrefix', () => {
  it('Kleinbuchstaben und Bindestriche, Umlaute zerlegt, leer → x', () => {
    expect(tabIdPrefix('Agent Konfiguration')).toBe('efa-tabs-agent-konfiguration');
    expect(tabIdPrefix('Übersicht')).toBe('efa-tabs-ubersicht');
    expect(tabIdPrefix('—')).toBe('efa-tabs-x');
  });

  it('Ränder abgeschnitten, lange Bindestrich-Läufe schnell', () => {
    expect(tabIdPrefix('  -- Agent / Konfiguration --  ')).toBe('efa-tabs-agent-konfiguration');
    const start = Date.now();
    expect(tabIdPrefix(`a${'-'.repeat(100_000)}b`)).toBe('efa-tabs-a-b');
    expect(Date.now() - start).toBeLessThan(500);
  });
});

describe('nextTabKey', () => {
  it('Pfeile mit Umlauf, gesperrte übersprungen', () => {
    expect(nextTabKey(ITEMS, 'docs', 'ArrowRight')).toBe('sources');
    expect(nextTabKey(ITEMS, 'sources', 'ArrowRight')).toBe('log');
    expect(nextTabKey(ITEMS, 'log', 'ArrowRight')).toBe('docs');
    expect(nextTabKey(ITEMS, 'docs', 'ArrowLeft')).toBe('log');
  });
  it('Pos1/Ende, unbekannte Taste null, aktueller gesperrt/unbekannt startet am Rand', () => {
    expect(nextTabKey(ITEMS, 'log', 'Home')).toBe('docs');
    expect(nextTabKey(ITEMS, 'docs', 'End')).toBe('log');
    expect(nextTabKey(ITEMS, 'docs', 'Enter')).toBeNull();
    expect(nextTabKey(ITEMS, 'settings', 'ArrowRight')).toBe('docs');
    expect(nextTabKey(ITEMS, 'settings', 'ArrowLeft')).toBe('log');
  });
  it('alle gesperrt → null', () => {
    expect(nextTabKey([{ key: 'a', label: 'A', disabled: true }], 'a', 'Home')).toBeNull();
  });
});

describe('TabPanel', () => {
  it('aktiv: tabpanel mit Verweis auf den Reiter', () => {
    const html = renderToStaticMarkup(createElement(TabPanel, { tabKey: 'docs', value: 'docs', idPrefix: 'p', children: 'Inhalt' }));
    expect(html).toContain('role="tabpanel"');
    expect(html).toContain('id="p-panel-docs"');
    expect(html).toContain('aria-labelledby="p-tab-docs"');
    expect(html).not.toContain('hidden');
  });
  it('inaktiv: nichts, mit keepMounted versteckt gerendert', () => {
    expect(renderToStaticMarkup(createElement(TabPanel, { tabKey: 'a', value: 'b', idPrefix: 'p', children: 'X' }))).toBe('');
    expect(renderToStaticMarkup(createElement(TabPanel, { tabKey: 'a', value: 'b', idPrefix: 'p', keepMounted: true, children: 'X' }))).toContain('hidden=""');
  });
});

void vi;

describe('Tasten und Randverlauf (2.6.0)', () => {
  const none = { altKey: false, ctrlKey: false, metaKey: false, shiftKey: false };
  it('mit Zusatztaste gehört der Druck dem Browser', () => {
    expect(hasModifier(none)).toBe(false);
    for (const k of ['altKey', 'ctrlKey', 'metaKey', 'shiftKey']) expect(hasModifier({ ...none, [k]: true })).toBe(true);
  });

  it('Verlauf nur, solange rechts Inhalt übersteht', () => {
    expect(hasOverflowRight({ scrollWidth: 500, clientWidth: 300, scrollLeft: 0 })).toBe(true);
    expect(hasOverflowRight({ scrollWidth: 500, clientWidth: 300, scrollLeft: 199.4 })).toBe(false);
    expect(hasOverflowRight({ scrollWidth: 300, clientWidth: 300, scrollLeft: 0 })).toBe(false);
    expect(render()).not.toContain('data-efa-tabs-more');
  });

  it('aktiver Reiter in der Textfarbe, Unterstrich in der Primärfarbe', () => {
    const html = render('sources');
    expect(html).toMatch(/border-\[var\(--color-primary\)\] signal-text-primary[^>]*data-efa-tab="sources"|data-efa-tab="sources"[^>]*border-\[var\(--color-primary\)\] signal-text-primary/);
    expect(html).not.toContain('text-[var(--color-primary)]');
  });
});

describe('Tastatur in Tabs und SegmentedControl', () => {
  type Handler = (e: unknown) => void;
  /** Führt die Komponente im Server-Rendering aus und gibt den `onKeyDown` ihrer Leiste zurück. */
  function keyHandler(render: () => unknown): Handler {
    let tree: unknown;
    renderToStaticMarkup(createElement(() => { tree = render(); return null; }));
    const find = (node: unknown): Handler | null => {
      if (Array.isArray(node)) return node.map(find).find(Boolean) ?? null;
      const props = (node as { props?: { onKeyDown?: Handler; children?: unknown } } | null)?.props;
      return props ? props.onKeyDown ?? find(props.children) : null;
    };
    return find(tree)!;
  }
  const press = (handler: Handler, key: string, mod: Record<string, boolean> = {}) => {
    const preventDefault = vi.fn();
    handler({ key, altKey: false, ctrlKey: false, metaKey: false, shiftKey: false, preventDefault, ...mod });
    return preventDefault;
  };

  const variants: Array<[string, (onChange: (k: string) => void) => unknown]> = [
    ['Tabs', (onChange) => Tabs({ items: ITEMS, value: 'docs', onChange, ariaLabel: 'Silo' } as never)],
    ['SegmentedControl', (onChange) => (SegmentedControl as unknown as (p: unknown) => unknown)({
      options: [{ value: 'docs', label: 'A' }, { value: 'sources', label: 'B' }], value: 'docs', onValueChange: onChange, 'aria-label': 'X',
    })],
  ];
  it.each(variants)('%s: Pfeil wechselt, mit Zusatztaste passiert nichts', (_name, make) => {
    const onChange = vi.fn();
    const handler = keyHandler(() => make(onChange));
    for (const mod of ['altKey', 'ctrlKey', 'metaKey', 'shiftKey']) {
      expect(press(handler, 'ArrowRight', { [mod]: true })).not.toHaveBeenCalled();
    }
    expect(onChange).not.toHaveBeenCalled();
    expect(press(handler, 'a')).not.toHaveBeenCalled();
    expect(press(handler, 'ArrowRight')).toHaveBeenCalledOnce();
    expect(onChange).toHaveBeenCalledExactlyOnceWith('sources');
  });
});
