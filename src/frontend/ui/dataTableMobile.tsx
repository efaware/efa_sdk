import React from 'react';

/** Reine Helfer der Kartenansicht von `DataTable` (≤ 640 px). */

interface Filterable {
  id: string;
  label: string;
  filter?: { type: 'text' } | { type: 'multi-select'; options: Array<{ value: string; label: string }> } | { type: 'boolean'; labelTrue?: string; labelFalse?: string };
}
interface Value { text?: string; selected?: string[]; bool?: 'true' | 'false' | null }

/** Wirksamer Filter einer Spalte in Worten („Admin, Nutzer“), sonst `null`. */
export function filterText(col: Filterable, value: Value | undefined): string | null {
  if (!col.filter || !value) return null;
  const f = col.filter;
  if (f.type === 'text') return value.text ? `„${value.text}“` : null;
  if (f.type === 'boolean') {
    if (value.bool == null) return null;
    return value.bool === 'true' ? f.labelTrue ?? 'Ja' : f.labelFalse ?? 'Nein';
  }
  if (!value.selected?.length) return null;
  return value.selected.map((v) => f.options.find((o) => o.value === v)?.label ?? v).join(', ');
}

/** Alle wirksamen Filter, auch die ausgeblendeter Spalten. */
export function activeFilters(columns: Filterable[], filters: Record<string, Value>): Array<{ id: string; label: string; text: string }> {
  return columns.flatMap((c) => {
    const text = filterText(c, filters[c.id]);
    return text === null ? [] : [{ id: c.id, label: c.label, text }];
  });
}

/**
 * Zeigt die Zelle nichts an? Leer sind auch „–“, „—“ und „-“ und Elemente, die nur so etwas
 * enthalten. Eigene Komponenten sowie Elemente ohne Inhalt (Statuspunkt, Bild), mit
 * Beschriftung oder Klick gelten nie als leer: Was sie zeigen, ist hier nicht erkennbar.
 */
export function isEmptyCell(node: React.ReactNode): boolean {
  if (node == null || typeof node === 'boolean') return true;
  if (typeof node === 'string') return /^[\s–—-]*$/.test(node);
  if (Array.isArray(node)) return node.every(isEmptyCell);
  if (!React.isValidElement<Record<string, unknown>>(node)) return false;
  if (typeof node.type !== 'string' && node.type !== React.Fragment) return false;
  const { children, onClick, title, 'aria-label': label } = node.props;
  if (children === undefined || onClick || title || label) return node.type === React.Fragment && children === undefined;
  return isEmptyCell(children as React.ReactNode);
}
