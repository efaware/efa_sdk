import { describe, it, expect } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { DataTable, filterRowsBySearch, normalizeSearchText, rowSearchText, type ColumnDef } from '../src/frontend/ui/DataTable';

/** Suche über der Tabelle (`searchable`, 2.2.0). */

interface Row { nr: number; name: string; status: string; end: string | null; done: boolean; tags: string[]; at: Date | null }
const columns: ColumnDef<Row>[] = [
  { id: 'nr', label: 'Nr.', accessor: (r) => r.nr },
  { id: 'name', label: 'Name', accessor: (r) => r.name },
  { id: 'status', label: 'Stand', accessor: (r) => r.status, filter: { type: 'multi-select', options: [{ value: 'gekuendigt', label: 'Gekündigt' }] } },
  { id: 'end', label: 'Vertragsende', type: 'date', accessor: (r) => r.end },
  { id: 'done', label: 'Erledigt', accessor: (r) => r.done, filter: { type: 'boolean', labelTrue: 'erledigt', labelFalse: 'offen' } },
  { id: 'tags', label: 'Punkte', accessor: (r) => r.tags, filter: { type: 'multi-select', options: [{ value: 'kt', label: 'Kaution' }] } },
  { id: 'hidden', label: 'Notiz', accessor: (r) => (r.nr === 7 ? 'intern' : ''), defaultVisible: false },
  { id: 'at', label: 'Angelegt', accessor: (r) => r.at },
];
const rows: Row[] = [
  { nr: 12, name: 'Jürgen Weiß', status: 'gekuendigt', end: '2027-01-31', done: true, tags: ['kt'], at: null },
  { nr: 7, name: 'Anna Schmidt', status: 'offen', end: null, done: false, tags: [], at: new Date(2026, 11, 3) },
];
const nrs = (q: string) => filterRowsBySearch(rows, columns, q).map((r) => r.nr);

describe('filterRowsBySearch', () => {
  it('ignoriert Groß-/Kleinschreibung, Akzente und ß', () => {
    expect(normalizeSearchText('Jürgen WEISS')).toBe('jurgen weiss');
    expect(nrs('weiss')).toEqual([12]);
    expect(nrs('JÜRG')).toEqual([12]);
  });

  it('sucht wie angezeigt: Datum, Beschriftung statt Code, Listen, Date ohne type', () => {
    expect(nrs('31.01.2027')).toEqual([12]);
    expect(nrs('03.12.2026')).toEqual([7]);
    expect(nrs('gekündigt')).toEqual([12]);
    expect(nrs('kaution')).toEqual([12]);
  });

  it('nur die Ja-Beschriftung eines Schalters zählt, leere Werte nicht', () => {
    expect(nrs('erledigt')).toEqual([12]);
    expect(rowSearchText(columns, rows[1])).not.toContain('offen \u0001 offen');
    expect(rowSearchText(columns, rows[0])).not.toContain('—');
  });

  it('findet auch in ausgeblendeten Spalten', () => {
    expect(nrs('intern')).toEqual([7]);
  });

  it('mehrere Wörter müssen alle vorkommen, leere Suche zeigt alles', () => {
    expect(nrs('anna schmidt')).toEqual([7]);
    expect(nrs('anna weiß')).toEqual([]);
    expect(nrs('   ')).toEqual([12, 7]);
  });
});

describe('DataTable – Suchfeld', () => {
  const render = (props: Record<string, unknown>) => renderToStaticMarkup(
    createElement(DataTable<Row, number>, { listId: 'search-test', rows, columns, rowKey: (r: Row) => r.nr, ...props }),
  );

  it('ohne `searchable` kein Suchfeld (Apps mit eigener Suche)', () => {
    expect(render({})).not.toContain('type="search"');
  });

  it('mit `searchable` steht das Suchfeld im Rahmen, Platzhalter einstellbar', () => {
    const html = render({ searchable: true, searchPlaceholder: 'Name, Nummer …' });
    expect(html).toContain('type="search"');
    expect(html).toContain('aria-label="In der Liste suchen"');
    expect(html).toContain('placeholder="Name, Nummer …"');
    expect(html.indexOf('type="search"')).toBeLessThan(html.indexOf('data-efa-row'));
  });
});
