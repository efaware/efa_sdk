import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync } from 'node:fs';
import { resolve } from 'node:path';

/**
 * Rundung nach Bedeutung: `sm` = Bedienelemente, `md` = Karten, Tabellen, Hinweise,
 * `lg` = Dialoge, Menüs, Panels. Die Werte kommen immer aus den Token der App.
 */
const UI = resolve(__dirname, '../src/frontend/ui');
const read = (file: string) => readFileSync(resolve(UI, file), 'utf8');
const TEMPLATE = resolve(__dirname, '../template/frontend');

describe('Radien des ui-Kits', () => {
  it('kein Baustein setzt einen festen Radius oder einen Token außerhalb von sm/md/lg', () => {
    for (const file of readdirSync(UI).filter((f) => f.endsWith('.tsx') || f.endsWith('.ts'))) {
      const found = read(file).match(/\brounded(?:-[a-z]+)?-(?:\[[^\]]+\]|\d?xl)|\brounded(?=[\s'"`])/g) ?? [];
      expect({ file, found }).toEqual({ file, found: [] });
    }
  });

  it.each(['Popover.tsx', 'Combobox.tsx', 'DropdownMenu.tsx', 'Dialog.tsx'])('%s: schwebende Fläche mit lg', (file) => {
    expect(read(file)).toMatch(/rounded-lg border border-\[var\(--color-border\)\]/);
  });

  it.each(['DateTimeField.tsx', 'field.ts', 'Button.tsx'])('%s: Bedienelement mit sm', (file) => {
    expect(read(file)).toContain('rounded-sm');
    expect(read(file)).not.toMatch(/rounded-(md|lg)/);
  });
});

describe('Token der Vorlage', () => {
  it.each(['converge-tokens.css', 'src/index.css'])('%s: 8/12/16 px, nichts von fremden Servern', (file) => {
    const css = readFileSync(resolve(TEMPLATE, file), 'utf8');
    const values = ['sm', 'md', 'lg'].map((k) => new RegExp(`--border-radius-${k}:\\s*(\\d+px)`).exec(css)?.[1]);
    expect(values).toEqual(['8px', '12px', '16px']);
    expect(css).not.toMatch(/https?:\/\//);
  });
});
