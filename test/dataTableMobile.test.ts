import { describe, it, expect, vi } from 'vitest';
import { createElement as h, Fragment } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';

vi.mock('../src/frontend/useIsMobile', () => ({ useIsMobile: () => true }));

import { DataTable, type ColumnDef } from '../src/frontend/ui/DataTable';
import { activeFilters, filterText, isEmptyCell } from '../src/frontend/ui/dataTableMobile';

/** Kartenansicht der Tabelle auf dem Handy (2.6.0). */

interface Row { id: number; name: string; phone: string | null; role: string; locked: boolean }
const columns: ColumnDef<Row>[] = [
  { id: 'name', label: 'Name', accessor: (r) => r.name, filter: { type: 'text' } },
  { id: 'phone', label: 'Telefon', accessor: (r) => r.phone },
  { id: 'role', label: 'Rolle', accessor: (r) => r.role, filter: { type: 'multi-select', options: [{ value: 'a', label: 'Admin' }, { value: 'u', label: 'Nutzer' }] } },
  { id: 'locked', label: 'Gesperrt', accessor: (r) => r.locked, cell: (r) => (r.locked ? 'Ja' : '–'), filter: { type: 'boolean' }, defaultVisible: false },
];
const rows: Row[] = [
  { id: 1, name: 'Anna', phone: null, role: 'a', locked: false },
  { id: 2, name: '', phone: '0851', role: 'u', locked: true },
];
const render = (filters?: Record<string, unknown>) => renderToStaticMarkup(
  h(DataTable<Row, number>, { listId: 'mobile-test', rows, columns, rowKey: (r: Row) => r.id, initialPrefs: filters ? { filters } as never : undefined }),
);

describe('DataTable auf dem Handy', () => {
  it('lässt leere Werte weg, die erste Spalte bleibt', () => {
    const [, anna, second] = render().split('data-efa-row=');
    expect(anna).toContain('Rolle');
    expect(anna).not.toContain('Telefon');
    expect(second).toContain('Name');
    expect(second).toContain('0851');
  });

  it('zeigt wirksame Filter an, auch die ausgeblendeter Spalten', () => {
    const html = render({ role: { selected: ['a'] }, locked: { bool: 'false' } });
    expect(html).toContain('Filter aktiv: Rolle: Admin · Gesperrt: Nein');
    expect(html).toContain('Filter aufheben');
    expect(html.match(/data-efa-row=/g)).toHaveLength(1);
  });

  it('ohne Filter keine Anzeige', () => {
    expect(render()).not.toContain('Filter aktiv');
  });
});

describe('filterText / activeFilters', () => {
  it('nennt den Filter in Worten, wirkungslose Werte nicht', () => {
    expect(filterText(columns[0], { text: 'an' })).toBe('„an“');
    expect(filterText(columns[0], { text: '' })).toBeNull();
    expect(filterText(columns[2], { selected: ['u', 'weg'] })).toBe('Nutzer, weg');
    expect(filterText(columns[2], { selected: [] })).toBeNull();
    expect(filterText(columns[3], { bool: 'true' })).toBe('Ja');
    expect(filterText(columns[3], { bool: null })).toBeNull();
    expect(filterText(columns[1], { text: 'x' })).toBeNull();
    expect(activeFilters(columns, { name: { text: 'x' } })).toEqual([{ id: 'name', label: 'Name', text: '„x“' }]);
  });
});

describe('isEmptyCell', () => {
  const Own = () => null;
  it.each([
    [null], [false], [''], [' – '], ['—'], [[null, '-']],
    [h('span', { className: 'muted' }, '–')], [h(Fragment)], [h('div', null, null, h('span', null, ''))],
  ])('leer: %#', (node) => expect(isEmptyCell(node)).toBe(true));

  it.each([
    [0], ['0'], ['a-b'], [h('span', { className: 'dot' })], [h(Own)], [h('img', { src: 'x' })],
    [h('button', { onClick: () => {} }, '–')], [h('span', { title: 'Nie angemeldet' }, '–')], [h('div', null, h(Own))],
  ])('nicht leer: %#', (node) => expect(isEmptyCell(node)).toBe(false));
});
