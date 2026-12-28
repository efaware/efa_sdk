import { describe, it, expect, vi } from 'vitest';
import { createElement as h } from 'react';
import { renderToStaticMarkup, renderToString } from 'react-dom/server';
import { computePlacement, watchPosition } from '../src/frontend/ui/anchor';
import { nextByKey, nextByText, trackKeyboard } from '../src/frontend/ui/menuPrimitive';
import { tabbables } from '../src/frontend/ui/layer';
import { Slot, composeHandlers, endsAnimation, mergeProps } from '../src/frontend/ui/slot';
import { Tooltip, TooltipProvider, isOnTheWay, opensInstantly } from '../src/frontend/ui/Tooltip';
import { Dialog } from '../src/frontend/ui/Dialog';
import * as DialogPrimitive from '../src/frontend/ui/dialogPrimitive';
import * as DropdownMenu from '../src/frontend/ui/DropdownMenu';

/**
 * Dialog, Menü und Tooltip ohne fremdes Paket: die Logik, die ohne DOM prüfbar ist, und das
 * Rendern auf dem Server. Fokus, Escape und Sperre der Seite laufen nur im Browser.
 */
const VIEW = { width: 1000, height: 800 };
const SIZE = { width: 200, height: 100 };
const at = (left: number, top: number) => ({ left, top, width: 80, height: 30 });

describe('computePlacement', () => {
  it('alle vier Seiten mit Abstand, mittig', () => {
    const a = at(400, 400);
    expect(computePlacement(a, SIZE, VIEW, { side: 'bottom', sideOffset: 4 })).toMatchObject({ left: 340, top: 434, side: 'bottom' });
    expect(computePlacement(a, SIZE, VIEW, { side: 'top', sideOffset: 4 })).toMatchObject({ left: 340, top: 296, side: 'top' });
    expect(computePlacement(a, SIZE, VIEW, { side: 'right', sideOffset: 4 })).toMatchObject({ left: 484, top: 365, side: 'right' });
    expect(computePlacement(a, SIZE, VIEW, { side: 'left', sideOffset: 4 })).toMatchObject({ left: 196, top: 365, side: 'left' });
  });

  it('align start/end mit alignOffset', () => {
    expect(computePlacement(at(400, 400), SIZE, VIEW, { align: 'start', alignOffset: 5 }).left).toBe(405);
    expect(computePlacement(at(400, 400), SIZE, VIEW, { align: 'end', alignOffset: 5 }).left).toBe(275);
  });

  it('klappt um, wenn auf der anderen Seite mehr Platz ist, sonst nicht', () => {
    expect(computePlacement(at(400, 760), SIZE, VIEW).side).toBe('top');
    expect(computePlacement(at(10, 400), SIZE, VIEW, { side: 'left' }).side).toBe('right');
    // Oben ist noch weniger Platz: unten bleiben.
    expect(computePlacement(at(400, 50), { width: 200, height: 790 }, VIEW).side).toBe('bottom');
  });

  it('bleibt mit Rand im Fenster und meldet den freien Platz', () => {
    const p = computePlacement(at(950, 400), SIZE, VIEW, { collisionPadding: 8 });
    expect(p.left).toBe(1000 - 200 - 8);
    expect(p.availableHeight).toBe(800 - 430 - 8);
    expect(p.availableWidth).toBe(984);
    expect(computePlacement(at(400, 0), SIZE, VIEW, { side: 'right', collisionPadding: { top: 12 } })).toMatchObject({ top: 12, availableHeight: 788 });
  });

  it('löst sich nicht vom Auslöser, wenn der hinausscrollt', () => {
    expect(computePlacement(at(-300, 400), SIZE, VIEW).left).toBe(-220);
  });

  it('avoidCollisions=false: weder umklappen noch verschieben', () => {
    expect(computePlacement(at(950, 760), SIZE, VIEW, { avoidCollisions: false })).toMatchObject({ left: 890, top: 790, side: 'bottom' });
  });
});

describe('watchPosition', () => {
  it('meldet jede neue Lage einmal und hört auf Wunsch auf', () => {
    const frames = new Map<number, () => void>();
    let id = 0;
    vi.stubGlobal('requestAnimationFrame', (fn: () => void) => (frames.set((id += 1), fn), id));
    vi.stubGlobal('cancelAnimationFrame', (n: number) => frames.delete(n));
    const paint = () => {
      const due = [...frames.values()];
      frames.clear();
      due.forEach((fn) => fn());
    };
    try {
      let top = 10;
      const onMove = vi.fn();
      const stop = watchPosition({ getBoundingClientRect: () => ({ left: 0, top }) as DOMRect }, onMove);
      paint();
      expect(onMove).toHaveBeenCalledTimes(0);
      top = 90;
      paint();
      paint();
      expect(onMove).toHaveBeenCalledTimes(1);
      stop();
      expect(frames.size).toBe(0);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe('trackKeyboard', () => {
  it('Taste setzt, Zeiger löscht; ohne Taste davor hört niemand auf den Zeiger', () => {
    // Eigene Attrappe: Node beachtet `removeEventListener(…, true)` nicht (nur `{ capture: true }`).
    const heard = new Map<string, () => void>();
    const page = {
      addEventListener: (type: string, fn: () => void) => heard.set(type, fn),
      removeEventListener: (type: string, fn: () => void) => heard.get(type) === fn && heard.delete(type),
    } as unknown as EventTarget;
    const byKeyboard = { current: false };
    const stop = trackKeyboard(byKeyboard, page);
    expect([...heard.keys()]).toEqual(['keydown']);
    heard.get('keydown')?.();
    expect(byKeyboard.current).toBe(true);
    heard.get('pointermove')?.();
    expect(byKeyboard.current).toBe(false);
    expect([...heard.keys()]).toEqual(['keydown']);
    heard.get('keydown')?.();
    stop();
    expect(heard.size).toBe(0);
  });
});

describe('Menü-Tasten', () => {
  it('Pfeile bleiben an den Enden stehen, Pos1/Ende und Bild auf/ab springen', () => {
    expect(nextByKey('ArrowDown', -1, 3)).toBe(0);
    expect(nextByKey('ArrowDown', 2, 3)).toBe(2);
    expect(nextByKey('ArrowUp', -1, 3)).toBe(2);
    expect(nextByKey('ArrowUp', 0, 3)).toBe(0);
    expect(nextByKey('Home', 2, 3)).toBe(0);
    expect(nextByKey('PageUp', 2, 3)).toBe(0);
    expect(nextByKey('End', 0, 3)).toBe(2);
    expect(nextByKey('PageDown', 0, 3)).toBe(2);
    expect(nextByKey('ArrowLeft', 0, 3)).toBe(-1);
    expect(nextByKey('End', -1, 0)).toBe(-1);
  });

  it('Buchstabensuche: weiterblättern, weitertippen, Umlaute, kein Treffer', () => {
    const labels = ['Bearbeiten', 'Ablegen', ' Bleibt', 'Ändern'];
    expect(nextByText(labels, 'b', -1)).toBe(0);
    expect(nextByText(labels, 'b', 0)).toBe(2);
    expect(nextByText(labels, 'bb', 2)).toBe(0);
    expect(nextByText(labels, 'bl', 0)).toBe(2);
    expect(nextByText(labels, 'be', 0)).toBe(0);
    expect(nextByText(labels, 'ä', -1)).toBe(3);
    expect(nextByText(labels, 'x', 0)).toBe(-1);
  });
});

describe('isOnTheWay: Zeiger zwischen Auslöser und Tooltip', () => {
  const box = { left: 100, top: 100, width: 100, height: 30 };
  it('in Richtung des Kästchens ja, daneben oder weg nein', () => {
    expect(isOnTheWay({ x: 150, y: 135 }, { x: 150, y: 150 }, box)).toBe(true);
    expect(isOnTheWay({ x: 150, y: 110 }, { x: 150, y: 150 }, box)).toBe(true);
    expect(isOnTheWay({ x: 260, y: 148 }, { x: 150, y: 150 }, box)).toBe(false);
    expect(isOnTheWay({ x: 150, y: 170 }, { x: 150, y: 150 }, box)).toBe(false);
  });
});

describe('opensInstantly: nächster Tooltip ohne Verzögerung', () => {
  it('nur kurz nach dem vorigen oder solange der offen ist, mit 0 nie', () => {
    expect(opensInstantly(true, Infinity, 300)).toBe(true);
    expect(opensInstantly(false, 299, 300)).toBe(true);
    expect(opensInstantly(false, 300, 300)).toBe(false);
    expect(opensInstantly(false, Infinity, 300)).toBe(false);
    expect(opensInstantly(true, 0, 0)).toBe(false);
    expect(opensInstantly(false, 0, 0)).toBe(false);
  });
});

describe('Schließ-Animation', () => {
  it('nur das Ende der laufenden Animation zählt, nicht das der abgebrochenen beim Öffnen', () => {
    expect(endsAnimation('exit', 'exit')).toBe(true);
    expect(endsAnimation('exit', 'enter')).toBe(false);
    expect(endsAnimation('fade, exit', 'exit')).toBe(true);
  });
});

describe('tabbables', () => {
  it('ohne gesperrte (auch über ihr fieldset), ausgeblendete und nicht per Tab erreichbare Elemente', () => {
    const el = (name: string, o: { tabIndex?: number; disabled?: boolean; visible?: boolean } = {}) => ({
      name,
      tabIndex: o.tabIndex ?? 0,
      // Ein Knopf im gesperrten fieldset hat selbst `disabled: false`; nur `:disabled` weiß es.
      disabled: false,
      matches: (selector: string) => selector === ':disabled' && (o.disabled ?? false),
      checkVisibility: () => o.visible ?? true,
    });
    const all = [el('a'), el('div', { tabIndex: -1 }), el('fieldset-knopf', { disabled: true }), el('versteckt', { visible: false }), el('z')];
    vi.stubGlobal('HTMLInputElement', class {});
    try {
      const found = tabbables({ querySelectorAll: () => all } as unknown as HTMLElement) as unknown as typeof all;
      expect(found.map((e) => e.name)).toEqual(['a', 'z']);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});

describe('asChild und Handler', () => {
  it('ohne Kind bleibt es leer, Text oder mehrere Kinder sind ein Fehler', () => {
    const tip = (child: unknown) => renderToStaticMarkup(h(Tooltip, { content: 'x', children: child as never }));
    for (const empty of [null, undefined, false, '']) expect(tip(empty)).toBe('');
    expect(() => tip('Text')).toThrow(/single React element/);
    expect(() => tip([h('i', { key: 1 }), h('i', { key: 2 })])).toThrow(/single React element/);
  });

  it('mergeProps: Kind gewinnt, beide Handler laufen (Kind zuerst), Klassen und Stile vereint', () => {
    const order: string[] = [];
    const merged = mergeProps(
      { id: 'a', className: 'x', style: { color: 'red', top: 1 }, onClick: () => order.push('wir'), onFocus: 1, 'aria-describedby': 'tip' },
      { id: 'b', className: 'y', style: { color: 'blue' }, onClick: () => order.push('kind'), 'aria-describedby': 'hilfe' },
    );
    (merged.onClick as () => void)();
    expect(order).toEqual(['kind', 'wir']);
    expect(merged).toMatchObject({ id: 'b', className: 'x y', style: { color: 'blue', top: 1 }, 'aria-describedby': 'hilfe tip' });
  });

  it('mergeProps: Handler ohne Gegenstück bleiben erhalten', () => {
    const ours = () => {};
    expect(mergeProps({ onClick: ours }, {}).onClick).toBe(ours);
    expect(mergeProps({ onClick: ours }, { onClick: undefined }).onClick).toBe(ours);
    expect(mergeProps({ 'aria-describedby': undefined }, {})['aria-describedby']).toBeUndefined();
  });

  it('composeHandlers: preventDefault des Aufrufers verhindert unseren Teil', () => {
    const ours = vi.fn();
    composeHandlers<{ defaultPrevented: boolean }>((e) => { e.defaultPrevented = true; }, ours)({ defaultPrevented: false });
    expect(ours).not.toHaveBeenCalled();
    composeHandlers(undefined, ours)({ defaultPrevented: false });
    expect(ours).toHaveBeenCalledOnce();
  });

  it('Slot legt Eigenschaften auf das Kind, statt ein Element zu rendern', () => {
    expect(renderToStaticMarkup(h(Slot, { title: 't' }, h('a', { href: '#' }, 'x')))).toBe('<a href="#" title="t">x</a>');
  });
});

describe('Rendern auf dem Server', () => {
  it('Dialog: nur der Auslöser, mit Rolle und Zustand', () => {
    const html = renderToString(h(Dialog, { open: true, onOpenChange: () => {}, title: 'T', trigger: h('button', { className: 'k' }, 'Auf'), children: 'x' }));
    expect(html).toContain('aria-haspopup="dialog"');
    expect(html).toContain('aria-expanded="true"');
    expect(html).toContain('data-state="open"');
    expect(html).not.toContain('role="dialog"');
  });

  it('DialogPrimitive ohne asChild rendert einen Knopf', () => {
    const html = renderToString(h(DialogPrimitive.Root, null, h(DialogPrimitive.Trigger, null, 'Auf'), h(DialogPrimitive.Close, null, 'Zu')));
    expect(html).toMatch(/^<button type="button" aria-haspopup="dialog" aria-expanded="false" data-state="closed">Auf<\/button><button type="button">Zu<\/button>$/);
  });

  it('DropdownMenu: Auslöser mit Rolle, gesperrt erkennbar', () => {
    const html = renderToString(
      h(DropdownMenu.Root, { open: false }, h(DropdownMenu.Trigger, { asChild: true, disabled: true }, h('button', null, 'Mehr')), h(DropdownMenu.Content, null, 'x')),
    );
    expect(html).toContain('aria-haspopup="menu"');
    expect(html).toContain('data-disabled=""');
    expect(html).toContain('disabled=""');
    expect(html).not.toContain('role="menu"');
  });

  it('DropdownMenu.Item mit asChild behält das eigene Element', () => {
    const html = renderToString(h(DropdownMenu.Root, null, h(DropdownMenu.PlainItem, { asChild: true, disabled: true }, h('button', { title: 'Haus' }))));
    expect(html).toMatch(/^<button title="Haus" role="menuitem"/);
    expect(html).toContain('aria-disabled="true"');
  });

  it('Teile außerhalb ihres Root melden, was fehlt', () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    expect(() => renderToString(h(DialogPrimitive.Title, null, 'T'))).toThrow(/DialogPrimitive\.Title/);
    expect(() => renderToString(h(DropdownMenu.Item, null, 'x'))).toThrow(/DropdownMenu\.Item/);
    vi.restoreAllMocks();
  });

  it('Tooltip: geschlossen, Kind unverändert, auch ohne Provider', () => {
    const tip = h(Tooltip, { content: 'Hilfe', children: h('button', { 'aria-describedby': 'x' }, 'i') });
    expect(renderToString(tip)).toBe('<button aria-describedby="x" data-state="closed">i</button>');
    expect(renderToString(h(TooltipProvider, { delayDuration: 600, skipDelayDuration: 0, children: tip }))).toContain('data-state="closed"');
  });
});
