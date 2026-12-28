import { describe, it, expect } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { DataTable, buildRenderItems, groupHeaderStyle, rowStyleFor, type ColumnDef, type DataTableSelectionProps } from '../src/frontend/ui/DataTable';

/** Nicht wählbare Zeilen (`selection.isSelectable`) und Zeilenstil (`rowStyle`). */
interface Row { id: string; name: string; fixed?: boolean }
const columns: ColumnDef<Row>[] = [{ id: 'name', label: 'Name', accessor: (r) => r.name }];
const rows: Row[] = [{ id: 'a', name: 'Alice' }, { id: 'b', name: 'Bob' }, { id: 's', name: 'Support', fixed: true }];

function render(selection: Partial<DataTableSelectionProps<string, Row>>, extra: Record<string, unknown> = {}): string {
  return renderToStaticMarkup(createElement(DataTable<Row, string>, {
    listId: 'rows-test', rows, columns, rowKey: (r: Row) => r.id,
    selection: { selected: new Set<string>(), onChange: () => {}, ...selection },
    ...extra,
  }));
}
const rowOf = (html: string, id: string) => html.split('data-efa-row="').find((p) => p.startsWith(`${id}"`)) ?? '';
const masterChecked = (html: string) => /<input[^>]*aria-label="Alle auswählen"[^>]*>/.exec(html)?.[0].includes('checked=""');

describe('DataTable – nicht wählbare Zeilen', () => {
  const isSelectable = (r: Row) => !r.fixed;

  it('ohne isSelectable hat jede Zeile eine Checkbox', () => {
    expect(render({}).match(/Zeile auswählen/g)).toHaveLength(3);
  });

  it('lässt die Checkbox weg, die Spalte bleibt bündig', () => {
    const html = render({ isSelectable });
    expect(html.match(/Zeile auswählen/g)).toHaveLength(2);
    expect(rowOf(html, 's')).not.toContain('Zeile auswählen');
    expect(rowOf(html, 's')).toMatch(/><div><\/div><div class="min-w-0 truncate">Support/);
  });

  it('„Alle“ ist angehakt, wenn alle wählbaren Zeilen gewählt sind', () => {
    expect(masterChecked(render({ isSelectable, selected: new Set(['a', 'b']) }))).toBe(true);
    expect(masterChecked(render({ selected: new Set(['a', 'b']) }))).toBe(false);
  });

  it('„Alle“ bleibt leer, wenn keine Zeile wählbar ist', () => {
    expect(masterChecked(render({ isSelectable: () => false }))).toBe(false);
  });
});

describe('DataTable – rowStyle', () => {
  const rowStyle = (r: Row) => (r.fixed ? { background: 'gold', gridTemplateColumns: 'none' } : undefined);

  it('färbt nur die Zeile und lässt das Raster der Tabelle stehen', () => {
    const html = render({}, { rowStyle });
    expect(rowOf(html, 's')).toContain('background:gold');
    expect(rowOf(html, 's')).toContain('grid-template-columns:var(--dt-cols)');
    expect(rowOf(html, 'a')).not.toContain('gold');
  });

  it('eine angehakte Zeile zeigt die Auswahlfarbe', () => {
    expect(rowOf(render({ selected: new Set(['s']) }, { rowStyle }), 's')).toContain('rgba(99,102,241,0.07)');
  });

  it('nie background und backgroundColor zugleich, sonst verliert React die Farbe beim Abwählen', () => {
    const own = { backgroundColor: 'gold', opacity: 0.8 };
    expect(rowStyleFor(own, true)).toEqual({ opacity: 0.8, background: 'rgba(99,102,241,0.07)' });
    expect(rowStyleFor(own, false)).toBe(own);
    expect(rowStyleFor(undefined, false)).toBeUndefined();
  });

  it('färbt den Kopf der zugeklappten Gruppe, die so eine Zeile enthält', () => {
    const html = render({}, { rowStyle, initialPrefs: { groupBy: ['name'] } });
    expect(html.match(/background:gold/g)).toHaveLength(1);
    const items = buildRenderItems(rows, ['name'], new Map([['name', columns[0]]]), new Set());
    expect(items.map((i) => i.rows?.length)).toEqual([1, 1, 1]);
  });

  it('Gruppenkopf: Stile ohne gesetzten Wert zählen nicht und nehmen ihm nicht die Fläche', () => {
    const byKind: ColumnDef<Row>[] = [...columns, { id: 'kind', label: 'Art', accessor: () => 'Konto' }];
    const grouped = (style: (r: Row) => Record<string, unknown> | undefined) =>
      render({}, { columns: byKind, rowStyle: style, initialPrefs: { groupBy: ['kind'] } });
    // „Support“ steht als letzte in der Gruppe, davor liefert jede Zeile ein leeres Stil-Objekt.
    expect(grouped((r) => ({ background: r.fixed ? 'gold' : undefined }))).toContain('style="background:gold;padding-left:12px"');
    expect(grouped(() => ({ background: undefined }))).toContain('style="background:var(--color-surface-raised);padding-left:12px"');
  });

  it('Gruppenkopf: nie background und backgroundColor zugleich', () => {
    expect(groupHeaderStyle([{ backgroundColor: 'gold', opacity: 0.8 }])).toEqual({ background: 'gold', opacity: 0.8 });
    expect(groupHeaderStyle([{ background: 'red', backgroundColor: 'gold' }])).toEqual({ background: 'red' });
    expect(groupHeaderStyle([undefined, {}])).toEqual({ background: 'var(--color-surface-raised)' });
  });
});
