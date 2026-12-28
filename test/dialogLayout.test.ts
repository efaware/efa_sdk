import { describe, it, expect, vi } from 'vitest';
import { createElement, forwardRef, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

/** Aufbau des Dialogs: fester Kopfbereich, feste Höhe, Ebenen. Ohne Portal, damit das Markup sichtbar ist. */
vi.mock('../src/frontend/ui/dialogPrimitive', () => {
  const pass = (tag: string) => forwardRef<HTMLElement, Record<string, unknown>>(function Part(
    { onOpenAutoFocus: _a, onEscapeKeyDown: _b, onInteractOutside: _c, asChild: _d, ...props }, ref) {
    return createElement(tag, { ...props, ref });
  });
  const bare = ({ children }: { children?: ReactNode }) => createElement('div', null, children);
  return {
    Root: bare, Portal: bare, Trigger: pass('button'), Overlay: pass('i'), Content: pass('section'),
    Title: pass('h2'), Description: pass('p'), Close: pass('button'),
  };
});
const { Dialog } = await import('../src/frontend/ui/Dialog');

const render = (props: Record<string, unknown> = {}) =>
  renderToStaticMarkup(createElement(Dialog, { open: true, title: 'Titel', children: 'Inhalt', ...props } as never));
const classOf = (html: string, tag: string) => new RegExp(`<${tag}[^>]*class="([^"]*)"`).exec(html)![1].split(/\s+/);

describe('Dialog – Aufbau', () => {
  it('headerExtra steht im festen Kopf, vor dem scrollenden Inhalt', () => {
    const html = render({ headerExtra: 'REITER' });
    expect(html.indexOf('REITER')).toBeGreaterThan(html.indexOf('Titel'));
    expect(html.indexOf('REITER')).toBeLessThan(html.indexOf('overflow-y-auto'));
    expect(html).toContain('--efa-tabs-fade:var(--color-surface)');
    expect(render()).not.toContain('--efa-tabs-fade');
  });

  it('height="fill" setzt eine feste Höhe, der Inhalt füllt sie', () => {
    const html = render({ height: 'fill' });
    expect(classOf(html, 'section')).toContain('h-[min(90dvh,52rem)]');
    expect(html).toMatch(/overflow-y-auto p-5 flex-1/);
    expect(classOf(render(), 'section')).not.toContain('h-[min(90dvh,52rem)]');
  });

  it('schneidet den Inhalt an den runden Ecken ab', () => {
    expect(classOf(render(), 'section')).toEqual(expect.arrayContaining(['rounded-lg', 'overflow-clip']));
    // Als Scroll-Container schöbe der Fokus auf ein sr-only-Feld Titel und X aus dem Bild.
    expect(classOf(render(), 'section')).not.toContain('overflow-hidden');
  });

  it('Abdunklung und Inhalt liegen auf einer Ebene, damit ein Dialog darüber den unteren abdunkelt', () => {
    const html = render();
    expect(classOf(html, 'i')).toContain('z-50');
    expect(classOf(html, 'section')).toContain('z-50');
  });

  it('Fußzeile bricht um, damit auf dem Handy kein Knopf aus dem Dialog ragt', () => {
    expect(render({ footer: 'KNÖPFE' })).toMatch(/class="[^"]*flex-wrap[^"]*"[^>]*>KNÖPFE/);
  });
});
