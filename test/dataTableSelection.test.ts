import { describe, it, expect } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { DataTable, SELECTION_COLUMN_WIDTH, type ColumnDef } from '../src/frontend/ui/DataTable';

/**
 * Auswahl-Checkbox (Desktop): Die Checkbox war klein und lag direkt am Text der
 * ersten Spalte; ein knapper Fehlklick löste `onRowClick` aus und sprang in den
 * Datensatz. Jetzt ist die ganze Auswahlzelle ein <label> und damit Klickfläche.
 */

interface Row { id: string; name: string }
const columns: ColumnDef<Row>[] = [{ id: 'name', label: 'Name', accessor: (r) => r.name }];
const rows: Row[] = [{ id: 'a', name: 'Alice' }];

function render(): string {
  return renderToStaticMarkup(
    createElement(DataTable<Row, string>, {
      listId: 'selection-test',
      rows,
      columns,
      rowKey: (r: Row) => r.id,
      onRowClick: () => {},
      selection: { selected: new Set<string>(), onChange: () => {} },
    }),
  );
}

describe('DataTable – Auswahl-Checkbox', () => {
  it('lässt Platz zwischen Checkbox und erster Spalte', () => {
    expect(SELECTION_COLUMN_WIDTH).toBeGreaterThanOrEqual(44);
  });

  it('macht die ganze Auswahlzelle zur Klickfläche', () => {
    const html = render();
    for (const label of ['Alle auswählen', 'Zeile auswählen']) {
      const re = new RegExp(`<label class="[^"]*self-stretch[^"]*"><input type="checkbox" class="w-\\[18px\\] h-\\[18px\\][^"]*"[^>]*aria-label="${label}"`);
      expect(html).toMatch(re);
    }
  });
});
