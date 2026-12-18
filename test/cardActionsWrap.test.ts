import { describe, it, expect } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { Card } from '../src/frontend/ui/Card';

/**
 * Card-Kopf: Aktionen (z. B. Filter-Pills) lagen mit `shrink-0` immer neben dem
 * Titel. Auf schmalen Bildschirmen passten sie nicht und überdeckten den Titel.
 * Jetzt bricht der Kopf um: die Aktionen rutschen unter den Titel und brechen selbst um.
 */
describe('Card – Aktionen im Kopf', () => {
  const html = renderToStaticMarkup(
    createElement(Card, { title: 'Passende Einheiten', actions: createElement('button', { type: 'button' }, 'Filter') }, 'Inhalt'),
  );

  it('lässt den Kopf umbrechen', () => {
    expect(html).toMatch(/<div class="flex flex-wrap items-start justify-between[^"]*">/);
  });

  it('hält die Aktionen nicht mehr starr in einer Zeile', () => {
    expect(html).not.toContain('shrink-0 flex items-center gap-2');
    expect(html).toContain('<div class="flex flex-wrap items-center gap-2 max-w-full"><button');
  });

  it('gibt dem Titel eine Mindestbreite, damit kleine Aktionen daneben bleiben', () => {
    expect(html).toContain('<div class="min-w-0 flex-1 basis-48"><h3');
  });
});
