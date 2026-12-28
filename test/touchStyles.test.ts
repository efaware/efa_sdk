import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';

const css = readFileSync(resolve(__dirname, '../src/frontend/ui/styles.css'), 'utf8');

describe('Handy und Tablet (styles.css)', () => {
  it('verhindert den Zoom beim Doppeltippen, nicht das Aufziehen', () => {
    expect(css).toMatch(/html \{[^}]*touch-action: manipulation;/);
  });

  it('setzt Felder nur auf iOS auf 16 px, stärker als eine einzelne Klasse', () => {
    const block = css.slice(css.indexOf('@supports (-webkit-touch-callout: none)'));
    expect(block).toMatch(/:root input[^,]*,\s*:root select,\s*:root textarea \{\s*font-size: 16px;/);
  });

  it('hält Toasts über dem Home-Indikator', () => {
    expect(css).toMatch(/\.toast-region \{[^}]*env\(safe-area-inset-bottom, 0px\)/);
  });
});
