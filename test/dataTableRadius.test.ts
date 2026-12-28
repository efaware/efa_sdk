import { describe, it, expect } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { DataTable, type ColumnDef } from '../src/frontend/ui/DataTable';

/**
 * Radien. Der Rahmen der Tabelle hat dieselben Ecken wie `Card` (`rounded-md`),
 * sonst steht eine eckige Tabelle zwischen runden Karten und Feldern.
 *
 * Die kleinen Bedienelemente darin nehmen nur `--border-radius-sm`: efa-studio-Apps
 * setzen weiche Ecken (`--border-radius-md: 12px`); nähme die DataTable dafür den
 * md-Token, würde die 16×16-Box im Mehrfach-Filter zum Kreis und jedes Filter-Feld
 * zur Pille. Die Box ist auf 4 px gedeckelt.
 */

interface Row { id: string; name: string }
const columns: ColumnDef<Row>[] = [{ id: 'name', label: 'Name', accessor: (r) => r.name }];
const rows: Row[] = [{ id: 'a', name: 'Alice' }];
const render = () => renderToStaticMarkup(
  createElement(DataTable<Row, string>, { listId: 'radius-test', rows, columns, rowKey: (r: Row) => r.id }),
);

describe('DataTable – Radien', () => {
  it('der Rahmen ist rund wie eine Card und schneidet seinen Inhalt ab', () => {
    const outer = render().match(/^<div class="([^"]*)" data-efa-list="radius-test"/);
    expect(outer?.[1].split(' ')).toEqual(expect.arrayContaining(['rounded-md', 'overflow-hidden']));
  });

  it('Kopf-Knöpfe und Zieh-Griff nehmen den kleinsten Token', () => {
    const html = render();
    expect(html).toContain('border-radius:var(--border-radius-sm)');
    expect(html).not.toMatch(/--border-radius-(md|lg|xl)/);
  });

  // Filter-Felder, Mehrfach-Filter-Box und Icon-Knöpfe stecken in Dropdowns und
  // erscheinen nicht im statischen Markup — daher zusätzlich die Quelle prüfen.
  it('nutzt im Quelltext für Bedienelemente keinen größeren Radius-Token als sm', () => {
    const src = readFileSync(resolve(__dirname, '../src/frontend/ui/DataTable.tsx'), 'utf8');
    expect(src).not.toMatch(/var\(--border-radius-(md|lg|xl)\)/);
    expect(src).not.toMatch(/rounded-(lg|xl|2xl|3xl|full)/);
    expect(src).toContain("'min(var(--border-radius-sm), 4px)'");
  });

  // Menüs stehen erst nach dem Öffnen im DOM, daher auch hier die Quelle.
  it('begrenzt beide Menüs auf den Platz im Fenster und lässt sie scrollen', () => {
    const src = readFileSync(resolve(__dirname, '../src/frontend/ui/DataTable.tsx'), 'utf8');
    const menus = src.match(/<DropdownMenu\.Content [^>]*>/g) ?? [];
    expect(menus).toHaveLength(2);
    for (const menu of menus) expect(menu).toContain('${MENU_FIT_CLASS}');
    expect(src).toMatch(/MENU_FIT_CLASS = 'max-h-\[var\(--radix-dropdown-menu-content-available-height\)\] overflow-y-auto'/);
  });
});
