/**
 * Converge DataTable — die plattformweite Listen-/Tabellen-Komponente.
 *
 * Implementiert den „Listen-Verhalten"-UX-Vertrag verbindlich:
 *
 *   1. Auswahl-Spalte links (Checkbox + Master) — opt-in via `selection`-Prop
 *   2. Bulk-Aktionen via `selection.bulkActions`
 *   3. Spalten-Header-Popover: Sortieren auf/ab, Filtern, Spalte ausblenden
 *   4. Zahnrad oben rechts: Spalten-Inventar mit Sichtbarkeit + Reihenfolge;
 *      zusätzlich lassen sich Spalten in der Kopfzeile am Griff verschieben und
 *      an der rechten Kante in der Breite ziehen (Doppelklick = Standardbreite)
 *   5. Persistente Ansicht via `useViewPreferences` (Pflicht: stabile `listId`),
 *      inkl. Reihenfolge und Spaltenbreiten —
 *      Persistenz wird über die `persistence`-Prop (ViewPreferencesAdapter)
 *      injiziert; ohne Adapter läuft die Ansicht rein In-Memory.
 *   6. Default-Ansicht + „Zurücksetzen"-Button im Zahnrad-Popover
 *   7. Export der aktuellen Ansicht (Filter, Sortierung, sichtbare Spalten in
 *      ihrer Reihenfolge) als CSV (`;`) oder Excel im Zahnrad — siehe
 *      `ColumnDef.exportValue`/`exportable` und die Props `exportable`/`exportFileName`
 *   8. Suche über der Tabelle (`searchable`, ab 2.2.0): alle Spalten, wie angezeigt,
 *      ohne Groß-/Kleinschreibung und Akzente; mehrere Wörter müssen alle vorkommen.
 *      Auswahl („Alle“) und Export wirken auf die Treffer.
 *
 * **Ecken:** der Rahmen nimmt `rounded-md` wie `Card`, die kleinen Bedienelemente
 * darin `--border-radius-sm` (siehe unten).
 *
 * **Datumsspalten** deklarieren `type: 'date'` bzw. `'datetime'`: die Tabelle
 * zeigt dann `DD.MM.YYYY` (bzw. `DD.MM.YYYY, HH:MM`) über `formatDate`/
 * `formatDateTime`, sortiert chronologisch, und der Textfilter trifft die
 * angezeigte Schreibweise. `Date`-Werte ohne `type` formatiert sie ebenfalls als
 * Datum. Eigene `cell`-Renderer müssen selbst über `@efa-one/sdk/frontend/format`
 * gehen — nie `toLocaleDateString` (liefert `7.10.2026` statt `07.10.2026`).
 *
 * Sortierung und Filterung erfolgen clientseitig — für < 1000 Zeilen völlig
 * ausreichend. Bei größeren Datenmengen wäre serverseitige Sortierung/Filterung
 * der nächste Schritt.
 *
 * **Mobil (≤640px, {@link useIsMobile}):** die Grid-Kopfzeile mit den
 * Popover-Triggern passt auf ~330px nicht und ist auf 40px breiten Zellen auch
 * nicht bedienbar. Stattdessen rendert die Tabelle eine kompakte Toolbar
 * („Alle" + Zahnrad) und jede Zeile als Karte, Beschriftung und Wert nebeneinander.
 * Leere Werte fehlen dort. Sortieren und Filtern liegen im Zahnrad (ab 2.6.0);
 * wirksame Filter stehen darunter unter „Filter aktiv“ und lassen sich aufheben.
 * Der Desktop-Zweig bleibt unverändert; zusätzlich fängt ein
 * `overflow-x-auto`-Container schmale Fenster ab, damit ein zu breites Grid in
 * sich scrollt statt das ganze Dokument seitwärts zu kippen. Ist das Grid breiter
 * als der Container, steht eine zweite Scrollleiste über der Tabelle (synchron zur
 * unteren) — bei langen Listen liegt die untere sonst außerhalb des Bildschirms.
 *
 * Die Komponente erwartet die Converge-Design-Tokens (`--color-*`,
 * `--border-radius-*`) im DOM und (für innen genutzte Klassen keine, aber ihre
 * Geschwister `Badge`/`Skeleton`) `@efa-one/sdk/frontend/ui/styles.css`.
 */
import React, { useEffect, useMemo, useRef, useState } from 'react';
import * as DropdownMenu from './DropdownMenu.js';
import { ChevronDown, ChevronUp, ChevronRight, Settings, EyeOff, Filter, RotateCcw, ArrowUp, ArrowDown, Layers, X, GripVertical, Download } from 'lucide-react';
import { Button } from './Button.js';
import { SearchInput } from './SearchInput.js';
import { activeFilters, filterText, isEmptyCell } from './dataTableMobile.js';
import { useViewPreferences, type ViewPreferencesAdapter } from '../viewPreferences.js';
import { useIsMobile } from '../useIsMobile.js';
import { formatDate, formatDateTime, formatFileStamp, type DateInput } from '../format.js';
import { downloadFile, toCsv, toXlsx, trimChar, XLSX_MIME, type ExportCell, type ExportTable } from './tableExport.js';

// Trennzeichen für komposite Gruppen-Keys (Unit Separator — kommt in
// User-Text nicht vor).
const GROUP_KEY_SEP = '\x1f';
const EMPTY_GROUP_LABEL = '– ohne –';

/** Menüs der Tabelle scrollen, wenn sie höher sind als der Platz im Fenster (viele Spalten); sonst wäre „Zurücksetzen“ ganz unten nicht erreichbar. */
const MENU_FIT_CLASS = 'max-h-[var(--radix-dropdown-menu-content-available-height)] overflow-y-auto';

// Radien der kleinen Bedienelemente (Kopf-Knöpfe, Filter-Felder, Icon-Knöpfe,
// Zieh-Griff). Sie nehmen bewusst den kleinsten Token: mit der Plattform-Rundung
// (sm/md/lg = 8/12/16 px) würden Felder sonst zu Pillen. Die 16×16-Box im
// Mehrfach-Filter ist auf 4 px gedeckelt, sonst wird sie zum Kreis und sieht aus
// wie ein Radio-Button.
const SMALL_CONTROL_RADIUS = 'var(--border-radius-sm)';
const CHECKBOX_RADIUS = 'min(var(--border-radius-sm), 4px)';

/** Breite der Auswahlspalte (Desktop). Breit genug, dass zwischen Checkbox und erster Spalte Luft bleibt. */
export const SELECTION_COLUMN_WIDTH = 48;

/**
 * Klickfläche der Auswahl-Checkbox (Desktop): die ganze Zelle samt Zeilenrand links, oben und unten.
 * Ein knapper Fehlklick neben der Checkbox schaltet die Auswahl um, statt `onRowClick` auszulösen.
 */
const SELECTION_CELL_CLASS = 'flex items-center self-stretch -my-2 py-2 -ml-3 pl-3 cursor-pointer';
const SELECTION_CHECKBOX_CLASS = 'w-[18px] h-[18px] cursor-pointer';

// ─── Typen ────────────────────────────────────────────────────────────────────

export type FilterDef =
  | { type: 'text' }
  | { type: 'multi-select'; options: Array<{ value: string; label: string }> }
  | { type: 'boolean'; labelTrue?: string; labelFalse?: string };

export interface ColumnDef<T> {
  id: string;                            // stabile Spalten-ID (Persistenz-Key)
  label: string;
  accessor: (row: T) => unknown;         // Wert für Sortierung + Default-Filter
  cell?: (row: T) => React.ReactNode;    // Render — Default: formatCellValue(col, row)
  /** 'date' → DD.MM.YYYY, 'datetime' → DD.MM.YYYY, HH:MM; sortiert chronologisch.
   *  Der accessor liefert dafür ISO-String, Epoch-ms oder `Date`. */
  type?: 'text' | 'date' | 'datetime';
  filter?: FilterDef;
  sortable?: boolean;
  width?: string;                        // CSS grid-template-columns Anteil ('1fr', '120px', …) — Default, bis der User zieht
  defaultVisible?: boolean;              // Default true
  /** Wert für CSV/Excel, wenn `accessor` nicht taugt (z. B. ein Code, den `cell`
   *  erst übersetzt). Default: `accessor` — Optionen eines multi-select-Filters
   *  und boolean-Filter-Labels werden dabei schon auf ihre Beschriftung abgebildet. */
  exportValue?: (row: T) => string | number | boolean | Date | null | undefined;
  /** `false` lässt die Spalte im Export weg (z. B. reine Aktions-Spalten). */
  exportable?: boolean;
}

interface FilterValue {
  // Diskriminierte Union analog zu FilterDef
  text?: string;
  selected?: string[];
  bool?: 'true' | 'false' | null;
}

/** Version der Code-Default-Ansicht. Beim Hochzählen werden alle pro Benutzer
 *  gespeicherten Ansichten mit älterer/fehlender Version einmalig auf den neuen
 *  Standard zurückgesetzt (Gate in useViewPreferences). Start bei 2, weil
 *  Bestands-Blobs kein `version`-Feld tragen (undefined !== 2 → Reset). */
export const DEFAULT_VIEW_VERSION = 2;

interface ViewPrefs {
  columnVisibility: Record<string, boolean>;
  columnOrder: string[];
  sort: { columnId: string; direction: 'asc' | 'desc' } | null;
  filters: Record<string, FilterValue>;
  /** Hierarchische Gruppierung: Reihenfolge der columnIds bestimmt die Ebenen.
   *  Leerer Array = keine Gruppierung. */
  groupBy: string[];
  /** Vom Benutzer gezogene Spaltenbreiten in px. Fehlt eine Spalte, gilt ihr
   *  `width` aus der ColumnDef. Optional, damit gespeicherte Ansichten von vor
   *  dem Feature ohne Versions-Bump (= ohne Reset) weiterlaufen. */
  columnWidths?: Record<string, number>;
  /** Schema-Version der Ansicht (siehe DEFAULT_VIEW_VERSION). */
  version?: number;
}

export interface DataTableSelectionProps<K, T = unknown> {
  selected: Set<K>;
  onChange: (next: Set<K>) => void;
  /** Inhalt für die Bulk-Bar (rechts), wird nur gerendert wenn ≥ 1 selected. */
  bulkActions?: React.ReactNode;
  /** `false` = Zeile ohne Checkbox, auch nicht über „Alle“. Default: jede Zeile wählbar (ab 2.5.0). */
  isSelectable?: (row: T) => boolean;
}

interface DataTableProps<T, K extends string | number> {
  listId: string;
  rows: T[];
  columns: ColumnDef<T>[];
  rowKey: (row: T) => K;
  onRowClick?: (row: T) => void;
  selection?: DataTableSelectionProps<K, T>;
  /** Optional überschrieben — Default berechnet sich aus columns. */
  initialPrefs?: Partial<ViewPrefs>;
  /** Footer-Status, z.B. „128 Einträge". */
  footer?: React.ReactNode;
  /**
   * Zusätzlicher Stil je Zeile, z. B. ein getönter Hintergrund für besondere Einträge
   * (ab 2.5.0). Gilt auch für den Kopf einer Gruppe, die so eine Zeile enthält, sonst
   * wäre sie zugeklappt unsichtbar. Eine angehakte Zeile behält ihre Auswahlfarbe.
   */
  rowStyle?: (row: T) => React.CSSProperties | undefined;
  /**
   * Wenn true, starten neu auftauchende Gruppen ausgeklappt statt zugeklappt
   * (z. B. Vorlagen nach Kategorie gruppiert). Manuelles Zuklappen bleibt
   * erhalten — nur erstmals gesehene Gruppen-Keys werden aufgeklappt.
   */
  groupsDefaultExpanded?: boolean;
  /**
   * Persistenz der Ansicht (Spalten/Sort/Filter/Gruppierung) pro Benutzer und
   * `listId`. Ohne Adapter bleibt die Ansicht In-Memory (kein Backend). Für den
   * Standard-Endpoint: `createViewPreferencesClient()` aus
   * `@efa-one/sdk/frontend/viewPreferences`.
   */
  persistence?: ViewPreferencesAdapter;
  /** Export (CSV/Excel) im Zahnrad anbieten. Default true; `false` z. B. ohne
   *  Export-Berechtigung. */
  exportable?: boolean;
  /** Dateiname ohne Endung, ergänzt um einen Zeitstempel. Default: `listId`. */
  exportFileName?: string;
  /**
   * Suchfeld über der Tabelle (ab 2.2.0). Sucht in allen Spalten, auch
   * ausgeblendeten, so wie die Werte angezeigt werden (siehe {@link filterRowsBySearch}).
   * Default `false`, damit Apps mit eigener Suche über der Tabelle kein zweites Feld bekommen.
   */
  searchable?: boolean;
  /** Platzhalter des Suchfelds. Default „Suchen …“. */
  searchPlaceholder?: string;
}

// ─── Default-Prefs aus den Column-Definitionen ───────────────────────────────

export function defaultPrefsFor<T>(columns: ColumnDef<T>[], overrides?: Partial<ViewPrefs>): ViewPrefs {
  const visibility: Record<string, boolean> = {};
  columns.forEach((c) => { visibility[c.id] = c.defaultVisible !== false; });
  return {
    columnVisibility: visibility,
    columnOrder: columns.map((c) => c.id),
    sort: null,
    filters: {},
    groupBy: [],
    columnWidths: {},
    version: DEFAULT_VIEW_VERSION,
    ...(overrides ?? {}),
  };
}

/**
 * Gleicht eine gespeicherte `columnOrder` mit der aktuellen Spaltendefinition ab:
 * unbekannte (entfernte) IDs fallen raus, neu hinzugekommene Spalten werden an ihrer
 * natürlichen Position aus `columns` eingefügt. So erscheint eine später ergänzte
 * Spalte auch in einer alten gespeicherten Ansicht — und am richtigen Platz —, ohne
 * dass dafür DEFAULT_VIEW_VERSION hochgezählt (und damit jede Ansicht verworfen)
 * werden muss.
 */
export function reconcileOrder<T>(columns: ColumnDef<T>[], order: string[]): string[] {
  const known = new Set(columns.map((c) => c.id));
  const result = order.filter((id) => known.has(id));
  const present = new Set(result);
  columns.forEach((c, idx) => {
    if (present.has(c.id)) return;
    result.splice(Math.min(idx, result.length), 0, c.id);
    present.add(c.id);
  });
  return result;
}

/**
 * Sichtbarkeit einer Spalte: gespeicherte Wahl des Nutzers, sonst der Code-Default.
 * Der Rückfall zählt für Spalten, die nach dem Speichern der Ansicht ergänzt wurden
 * (siehe reconcileOrder) — eine neue Spalte mit `defaultVisible: false` bleibt so aus.
 */
export function isColumnVisible<T>(column: ColumnDef<T>, visibility: Record<string, boolean>): boolean {
  return visibility[column.id] ?? column.defaultVisible !== false;
}

// ─── Zellwerte (Anzeige, Datum) ──────────────────────────────────────────────

function isDateColumn<T>(col: ColumnDef<T>, value: unknown): boolean {
  return col.type === 'date' || col.type === 'datetime' || (col.type == null && value instanceof Date);
}

/** Zeitstempel in ms oder `null` (leer/unparsbar) — für die chronologische Sortierung. */
function timeOf(value: unknown): number | null {
  if (value == null || value === '') return null;
  const t = value instanceof Date ? value.getTime() : new Date(value as string | number).getTime();
  return Number.isNaN(t) ? null : t;
}

/**
 * Text, den die Tabelle für eine Zelle ohne eigenen `cell`-Renderer zeigt — und
 * gegen den der Textfilter sucht. Datumsspalten laufen über die Plattform-
 * Formatierer (`DD.MM.YYYY`), leere/ungültige Datumswerte werden zu „—".
 */
export function formatCellValue<T>(col: ColumnDef<T>, row: T): string {
  const v = col.accessor(row);
  if (isDateColumn(col, v)) {
    return col.type === 'datetime' ? formatDateTime(v as DateInput) : formatDate(v as DateInput);
  }
  return String(v ?? '');
}

// ─── Suche ───────────────────────────────────────────────────────────────────

/** Klein, ohne Akzente, ß als ss: „Müller“ findet „muller“ und „MÜLLER“. */
export function normalizeSearchText(s: string): string {
  return s.toLocaleLowerCase('de-DE').normalize('NFD').replace(/\p{M}/gu, '').replace(/ß/g, 'ss');
}

/** Ein Spaltenwert so, wie man ihn liest: Datum formatiert, Codes eines
 *  multi-select-Filters als Beschriftung, `true` als `labelTrue` eines boolean-Filters. */
function searchTextOf<T>(col: ColumnDef<T>, row: T): string {
  const v = col.accessor(row);
  if (v == null || v === '') return '';
  if (typeof v === 'boolean') return v && col.filter?.type === 'boolean' ? col.filter.labelTrue ?? '' : '';
  if (isDateColumn(col, v)) return formatCellValue(col, row);
  const options = col.filter?.type === 'multi-select' ? col.filter.options : null;
  const label = (x: unknown): string => options?.find((o) => o.value === String(x))?.label ?? String(x);
  return Array.isArray(v) ? v.map(label).join(' ') : label(v);
}

/** Alle Spalten einer Zeile als ein normalisierter Suchtext, auch ausgeblendete. */
export function rowSearchText<T>(columns: ColumnDef<T>[], row: T): string {
  return normalizeSearchText(columns.map((c) => searchTextOf(c, row)).filter(Boolean).join(' \u0001 '));
}

/** Zeilen, in denen jedes Wort der Suche irgendwo vorkommt. Leere Suche: alle Zeilen. */
export function filterRowsBySearch<T>(rows: T[], columns: ColumnDef<T>[], query: string): T[] {
  const terms = normalizeSearchText(query).split(/\s+/).filter(Boolean);
  if (terms.length === 0) return rows;
  return rows.filter((r) => {
    const text = rowSearchText(columns, r);
    return terms.every((t) => text.includes(t));
  });
}

/** Suchbegriff je `listId` für die laufende Seite: nach dem Sprung auf eine
 *  Detailseite und zurück steht die Suche noch da. Bewusst nicht in den
 *  gespeicherten Ansichten — eine Tage später noch aktive Suche verwirrt. */
const rememberedSearch = new Map<string, string>();

// ─── Export ──────────────────────────────────────────────────────────────────

/**
 * Exportwert einer Zelle: Zahlen bleiben Zahlen, Datumswerte echte Datumswerte
 * (Excel formatiert `DD.MM.YYYY`), alles andere Text. Ohne `exportValue` gilt der
 * `accessor`; dessen Codes bildet ein multi-select- bzw. boolean-Filter auf seine
 * Beschriftung ab — so steht im Export, was der Benutzer im Filter sieht.
 */
export function exportCellOf<T>(col: ColumnDef<T>, row: T): ExportCell {
  const v = col.exportValue ? col.exportValue(row) : col.accessor(row);
  if (v == null || v === '') return null;
  if (isDateColumn(col, v)) {
    const t = timeOf(v);
    if (t != null) return { date: new Date(t), withTime: col.type === 'datetime' };
    // Unparsbar: aus dem accessor leer (die Tabelle zeigt „—"), ein bewusst
    // gelieferter exportValue-Text („unbekannt") bleibt dagegen stehen.
    return col.exportValue ? String(v) : null;
  }
  const f = col.exportValue ? undefined : col.filter;
  if (typeof v === 'boolean') {
    if (f?.type === 'boolean') return v ? (f.labelTrue ?? 'Ja') : (f.labelFalse ?? 'Nein');
    return v ? 'Ja' : 'Nein';
  }
  if (typeof v === 'number') {
    if (!Number.isFinite(v)) return null;
    // Zahlencode mit Filter-Beschriftung (Filter vergleicht per String) → Label.
    const opt = f?.type === 'multi-select' ? f.options.find((o) => o.value === String(v)) : undefined;
    return opt ? opt.label : v;
  }
  const labelOf = (x: unknown): string => {
    const s = String(x);
    return f?.type === 'multi-select' ? (f.options.find((o) => o.value === s)?.label ?? s) : s;
  };
  if (Array.isArray(v)) return v.map(labelOf).join(', ');
  return labelOf(v);
}

/** Kopfzeile + Werte für den Export; Spalten mit `exportable: false` fallen weg. */
export function buildExportTable<T>(rows: T[], visibleColumns: ColumnDef<T>[]): ExportTable {
  const cols = visibleColumns.filter((c) => c.exportable !== false);
  return {
    headers: cols.map((c) => c.label),
    rows: rows.map((r) => cols.map((c) => exportCellOf(c, r))),
  };
}

/** Dateiname: Basis (unsichere Zeichen ersetzt) + `_YYYY-MM-DD_HH-MM-SS`. */
export function exportFileBase(name: string, now: Date = new Date()): string {
  const base = trimChar(name.trim().replace(/[\\/:*?"<>|\s]+/g, '_'), '_') || 'export';
  return `${base}_${formatFileStamp(now)}`;
}

// ─── Spalten-Reihenfolge + -Breite ───────────────────────────────────────────

/** Untergrenze beim Ziehen: Label + Sortier-Pfeil bleiben gerade noch lesbar. */
export const MIN_COLUMN_WIDTH = 60;
/**
 * Untergrenze für flexible Spalten (`1fr`, `2fr`, …). Ohne sie löst `fr` auf 0 auf, sobald die festen
 * Spalten breiter sind als die Tabelle: die Spalte ist da, aber unsichtbar, bis man sie zieht. Mit
 * Untergrenze scrollt die Tabelle stattdessen waagerecht.
 */
export const MIN_FLEX_COLUMN_WIDTH = 120;
/** Obergrenze, damit ein verrutschter Zug die Tabelle nicht unbenutzbar macht. */
export const MAX_COLUMN_WIDTH = 1600;
/** Schrittweite der Pfeiltasten an der Ziehkante. */
const KEYBOARD_RESIZE_STEP = 16;

export function clampColumnWidth(px: number): number {
  if (!Number.isFinite(px)) return MIN_COLUMN_WIDTH;
  return Math.round(Math.min(MAX_COLUMN_WIDTH, Math.max(MIN_COLUMN_WIDTH, px)));
}

/**
 * Verschiebt `sourceId` vor bzw. hinter `targetId`. Arbeitet auf der VOLLEN
 * Reihenfolge (inkl. ausgeblendeter Spalten), damit diese ihre Position relativ
 * zu den Nachbarn behalten. Unbekannte IDs oder source === target → unverändert.
 */
export function reorderColumns(
  order: string[],
  sourceId: string,
  targetId: string,
  side: 'before' | 'after',
): string[] {
  if (sourceId === targetId) return order;
  if (!order.includes(sourceId) || !order.includes(targetId)) return order;
  const without = order.filter((id) => id !== sourceId);
  const targetIdx = without.indexOf(targetId);
  without.splice(side === 'before' ? targetIdx : targetIdx + 1, 0, sourceId);
  return without;
}

/** `1fr` → `minmax(120px, 1fr)`; alles andere (px, rem, eigenes `minmax(…)`) bleibt, wie es ist. */
function withFlexMinimum(width: string): string {
  return /^(?:\d+(?:\.\d+)?|\.\d+)fr$/.test(width.trim()) ? `minmax(${MIN_FLEX_COLUMN_WIDTH}px, ${width.trim()})` : width;
}

/** `grid-template-columns` für Kopfzeile + Zeilen: gezogene Breite vor Code-Default. */
export function gridTemplateFor<T>(
  visibleColumns: ColumnDef<T>[],
  columnWidths: Record<string, number> | undefined,
  hasSelection: boolean,
): string {
  const cols: string[] = [];
  if (hasSelection) cols.push(`${SELECTION_COLUMN_WIDTH}px`);
  visibleColumns.forEach((c) => {
    const w = columnWidths?.[c.id];
    cols.push(typeof w === 'number' && Number.isFinite(w) ? `${clampColumnWidth(w)}px` : withFlexMinimum(c.width ?? '1fr'));
  });
  cols.push('40px');  // Zahnrad-Spalte
  return cols.join(' ');
}

// ─── Gruppierung ──────────────────────────────────────────────────────────────

/** Normalisiert einen Accessor-Output zum Gruppierungs-Label (Strings, Arrays joined). */
export function groupLabelOf(value: unknown): string {
  if (value == null) return '';
  if (Array.isArray(value)) return value.map(String).join(', ');
  const s = String(value).trim();
  return s;
}

interface RenderItem<T> {
  kind: 'group' | 'row';
  // Gruppe:
  key?: string;          // composite path
  level?: number;        // 0-based
  label?: string;
  count?: number;
  expanded?: boolean;
  /** Alle Zeilen der Gruppe, auch der Untergruppen (für `rowStyle`). */
  rows?: T[];
  // Zeile:
  row?: T;
}

/**
 * Gruppen-Beschriftung eines Zellwerts (= Teil des Gruppen-Keys). Datumsspalten
 * gruppieren nach dem angezeigten Tag — auch 'datetime', sonst entstünde je Minute
 * eine Gruppe —, leere Werte landen in „– ohne –".
 */
function groupBucketLabel<T>(col: ColumnDef<T>, raw: unknown): string {
  const lbl = isDateColumn(col, raw)
    ? (timeOf(raw) == null ? '' : formatDate(raw as DateInput))
    : groupLabelOf(raw);
  return lbl || EMPTY_GROUP_LABEL;
}

export function buildRenderItems<T>(
  rows: T[],
  groupBy: string[],
  columnsById: Map<string, ColumnDef<T>>,
  expandedGroups: Set<string> | 'all',
): RenderItem<T>[] {
  if (groupBy.length === 0) return rows.map((row) => ({ kind: 'row' as const, row }));

  const out: RenderItem<T>[] = [];

  const recurse = (subset: T[], depth: number, parentKey: string): void => {
    if (depth >= groupBy.length) {
      subset.forEach((row) => out.push({ kind: 'row', row }));
      return;
    }
    const col = columnsById.get(groupBy[depth]);
    if (!col) {
      subset.forEach((row) => out.push({ kind: 'row', row }));
      return;
    }
    // Bucket by label-of-accessor; stabile Reihenfolge: erstes Auftreten.
    // Datumsspalten gruppieren nach dem angezeigten Tag, nicht nach dem ISO-Rohwert.
    const buckets = new Map<string, T[]>();
    const bucketTime = new Map<string, number | null>();
    let chronological = false;
    for (const r of subset) {
      const raw = col.accessor(r);
      const isDate = isDateColumn(col, raw);
      if (isDate) chronological = true;
      const bucketLabel = groupBucketLabel(col, raw);
      const arr = buckets.get(bucketLabel) ?? [];
      arr.push(r);
      buckets.set(bucketLabel, arr);
      if (!bucketTime.has(bucketLabel)) bucketTime.set(bucketLabel, isDate ? timeOf(raw) : null);
    }
    // Empty group ans Ende sortieren, sonst alphabetisch nach Locale —
    // Datumsgruppen chronologisch („07.10." vor „01.11.").
    const labels = Array.from(buckets.keys()).sort((a, b) => {
      if (a === EMPTY_GROUP_LABEL) return 1;
      if (b === EMPTY_GROUP_LABEL) return -1;
      if (chronological) return (bucketTime.get(a) ?? 0) - (bucketTime.get(b) ?? 0);
      return a.localeCompare(b, 'de');
    });
    for (const label of labels) {
      const childRows = buckets.get(label)!;
      const key = parentKey ? `${parentKey}${GROUP_KEY_SEP}${label}` : label;
      const expanded = expandedGroups === 'all' || expandedGroups.has(key);
      out.push({
        kind: 'group',
        key,
        level: depth,
        label,
        count: childRows.length,
        expanded,
        rows: childRows,
      });
      if (expanded) recurse(childRows, depth + 1, key);
    }
  };

  recurse(rows, 0, '');
  return out;
}

/** Sammelt ALLE Gruppen-Keys (alle Ebenen), unabhängig vom Aufklapp-Zustand. */
export function collectAllGroupKeys<T>(
  rows: T[],
  groupBy: string[],
  columnsById: Map<string, ColumnDef<T>>,
): string[] {
  const keys: string[] = [];
  const recurse = (subset: T[], depth: number, parentKey: string): void => {
    if (depth >= groupBy.length) return;
    const col = columnsById.get(groupBy[depth]);
    if (!col) return;
    const buckets = new Map<string, T[]>();
    for (const r of subset) {
      // Dieselbe Beschriftung wie buildRenderItems — sonst passen die Keys nicht.
      const lbl = groupBucketLabel(col, col.accessor(r));
      const arr = buckets.get(lbl) ?? [];
      arr.push(r);
      buckets.set(lbl, arr);
    }
    for (const [label, childRows] of buckets) {
      const key = parentKey ? `${parentKey}${GROUP_KEY_SEP}${label}` : label;
      keys.push(key);
      recurse(childRows, depth + 1, key);
    }
  };
  recurse(rows, 0, '');
  return keys;
}

/**
 * Stil einer Zeile: angehakt gewinnt die Auswahlfarbe. `backgroundColor` fällt dann weg statt
 * neben `background` zu stehen, sonst löscht React es beim Abwählen und setzt es nicht neu.
 */
export function rowStyleFor(own: React.CSSProperties | undefined, isChecked: boolean): React.CSSProperties | undefined {
  if (!isChecked) return own;
  const { backgroundColor: _own, ...rest } = own ?? {};
  return { ...rest, background: 'rgba(99,102,241,0.07)' };
}

/**
 * Stil eines Gruppenkopfs: der erste Zeilenstil der Gruppe, der wirklich etwas setzt
 * (`{ background: undefined }` zählt nicht). Die Fläche steht immer in `background`, nie daneben
 * in `backgroundColor`, sonst bleibt der Kopf durchsichtig, wenn der Zeilenstil wegfällt.
 */
export function groupHeaderStyle(styles: Array<React.CSSProperties | undefined>): React.CSSProperties {
  const own = styles
    .map((s) => Object.fromEntries(Object.entries(s ?? {}).filter(([, v]) => v != null && v !== '')) as React.CSSProperties)
    .find((s) => Object.keys(s).length > 0);
  const { background, backgroundColor, ...rest } = own ?? {};
  return { background: background ?? backgroundColor ?? 'var(--color-surface-raised)', ...rest };
}

// ─── Komponente ───────────────────────────────────────────────────────────────

export function DataTable<T, K extends string | number>({
  listId, rows, columns, rowKey, onRowClick, selection, initialPrefs, footer, rowStyle, groupsDefaultExpanded, persistence,
  exportable = true, exportFileName, searchable = false, searchPlaceholder = 'Suchen …',
}: DataTableProps<T, K>): React.ReactElement {
  const defaultPrefs = useMemo(() => defaultPrefsFor(columns, initialPrefs), [columns, initialPrefs]);
  const [prefs, setPrefs, reset] = useViewPreferences<ViewPrefs>(listId, defaultPrefs, persistence);
  // Karten-Reflow statt Grid — siehe Doc-Header.
  const isMobile = useIsMobile();

  // Suche: bleibt beim Wechsel der `listId` stehen (z. B. Umschalter „Laufend/Alle“).
  const [search, setSearchState] = useState(() => (searchable ? rememberedSearch.get(listId) ?? '' : ''));
  const query = searchable ? search : '';
  const setSearch = (v: string): void => {
    setSearchState(v);
    if (v) rememberedSearch.set(listId, v); else rememberedSearch.delete(listId);
  };

  // Expanded-Gruppen sind bewusst NICHT in den ViewPrefs — User-Experience-
  // Entscheidung: jeder Besuch der Liste startet mit allen Gruppen zugeklappt
  // (außer `groupsDefaultExpanded`, siehe unten).
  const [expandedGroups, setExpandedGroups] = useState<Set<string>>(new Set());
  const toggleGroup = (key: string): void => {
    setExpandedGroups((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key); else next.add(key);
      return next;
    });
  };

  const columnsById = useMemo(
    () => new Map(columns.map((c) => [c.id, c] as const)),
    [columns],
  );

  // Robustheit: groupBy kann beim Schema-Upgrade fehlen — für alten Cache.
  const groupBy = prefs.groupBy ?? [];
  const columnWidths = prefs.columnWidths ?? {};

  // Spalte, die gerade am Griff gezogen wird, + aktuelle Einfüge-Position.
  const [dragColumnId, setDragColumnId] = useState<string | null>(null);
  const [dropTarget, setDropTarget] = useState<{ id: string; side: 'before' | 'after' } | null>(null);
  // Während des Breiten-Ziehens wird das Grid-Template direkt an diesem
  // Container (CSS-Variable) gesetzt — sonst rendert jede Mausbewegung alle Zeilen.
  const containerRef = useRef<HTMLDivElement>(null);
  // Kopfzeile: ihre Breite (`min-w-min`) ist die Grid-Breite → Maß für die obere Scrollleiste.
  const headerRef = useRef<HTMLDivElement>(null);

  // Nachträglich ergänzte Spalten in eine evtl. gespeicherte Ansicht einsortieren.
  const effectiveOrder = useMemo(() => reconcileOrder(columns, prefs.columnOrder), [columns, prefs.columnOrder]);

  // Default-aufgeklappte Gruppen: neu auftauchende Keys einmalig aufklappen,
  // ohne manuell zugeklappte Gruppen wieder zu öffnen.
  const seenGroupKeysRef = useRef<Set<string>>(new Set());
  useEffect(() => {
    if (!groupsDefaultExpanded || groupBy.length === 0) return;
    const fresh = collectAllGroupKeys(rows, groupBy, columnsById).filter((k) => !seenGroupKeysRef.current.has(k));
    if (fresh.length === 0) return;
    fresh.forEach((k) => seenGroupKeysRef.current.add(k));
    setExpandedGroups((prev) => {
      const next = new Set(prev);
      fresh.forEach((k) => next.add(k));
      return next;
    });
  }, [groupsDefaultExpanded, rows, groupBy, columnsById]);

  const visibleColumns = useMemo(() => {
    const byId = new Map(columns.map((c) => [c.id, c] as const));
    return effectiveOrder
      .map((id) => byId.get(id))
      .filter((c): c is ColumnDef<T> => Boolean(c) && isColumnVisible(c!, prefs.columnVisibility));
  }, [columns, effectiveOrder, prefs.columnVisibility]);

  // Sortierung + Filterung clientseitig.
  const searchedRows = useMemo(() => filterRowsBySearch(rows, columns, query), [rows, columns, query]);
  const sortedFilteredRows = useMemo(() => {
    let out = searchedRows;
    // Filter
    for (const col of columns) {
      const f = prefs.filters[col.id];
      if (!f || !col.filter) continue;
      if (col.filter.type === 'text' && f.text) {
        const q = f.text.toLowerCase();
        out = out.filter((r) => {
          const v = col.accessor(r);
          if (v == null) return false;
          // Datumsspalten: gegen die angezeigte Schreibweise suchen („07.10").
          const text = isDateColumn(col, v) ? formatCellValue(col, r) : String(v);
          return text.toLowerCase().includes(q);
        });
      } else if (col.filter.type === 'multi-select' && f.selected && f.selected.length > 0) {
        const set = new Set(f.selected);
        out = out.filter((r) => {
          const v = col.accessor(r);
          if (Array.isArray(v)) return v.some((x) => set.has(String(x)));
          return v != null && set.has(String(v));
        });
      } else if (col.filter.type === 'boolean' && f.bool != null) {
        out = out.filter((r) => String(Boolean(col.accessor(r))) === f.bool);
      }
    }
    // Sort
    if (prefs.sort) {
      const col = columns.find((c) => c.id === prefs.sort!.columnId);
      if (col) {
        const dir = prefs.sort.direction === 'asc' ? 1 : -1;
        out = [...out].sort((a, b) => {
          let va = col.accessor(a);
          let vb = col.accessor(b);
          if (isDateColumn(col, va) || isDateColumn(col, vb)) {
            va = timeOf(va);
            vb = timeOf(vb);
          }
          if (va == null && vb == null) return 0;
          if (va == null) return 1 * dir;
          if (vb == null) return -1 * dir;
          if (typeof va === 'number' && typeof vb === 'number') return (va - vb) * dir;
          return String(va).localeCompare(String(vb), 'de') * dir;
        });
      }
    }
    return out;
  }, [searchedRows, columns, prefs.filters, prefs.sort]);

  // ── Selection ────────────────────────────────────────────────────────────
  // Nicht wählbare Zeilen zählen weder für „Alle“ noch kommen sie darüber in die Auswahl.
  const canSelect = (r: T): boolean => selection?.isSelectable?.(r) ?? true;
  const selectableRows = selection?.isSelectable ? sortedFilteredRows.filter(canSelect) : sortedFilteredRows;
  const allSelected = !!selection && selectableRows.length > 0
    && selectableRows.every((r) => selection.selected.has(rowKey(r)));
  const toggleAll = (): void => {
    if (!selection) return;
    const next = new Set(selection.selected);
    if (allSelected) selectableRows.forEach((r) => next.delete(rowKey(r)));
    else selectableRows.forEach((r) => next.add(rowKey(r)));
    selection.onChange(next);
  };
  const toggleOne = (key: K): void => {
    if (!selection) return;
    const next = new Set(selection.selected);
    if (next.has(key)) next.delete(key);
    else next.add(key);
    selection.onChange(next);
  };

  // ── Grid-Template ────────────────────────────────────────────────────────
  const gridTemplate = useMemo(
    () => gridTemplateFor(visibleColumns, columnWidths, !!selection),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [selection, visibleColumns, prefs.columnWidths],
  );

  // ── Handlers (Header-Popover) ────────────────────────────────────────────
  const setSort = (columnId: string, direction: 'asc' | 'desc'): void => {
    setPrefs({ ...prefs, sort: { columnId, direction } });
  };
  const clearSort = (): void => {
    setPrefs({ ...prefs, sort: null });
  };
  const setColumnVisible = (columnId: string, visible: boolean): void => {
    setPrefs({
      ...prefs,
      columnVisibility: { ...prefs.columnVisibility, [columnId]: visible },
    });
  };
  const moveColumn = (columnId: string, dir: -1 | 1): void => {
    const order = [...effectiveOrder];
    const idx = order.indexOf(columnId);
    if (idx < 0) return;
    const newIdx = idx + dir;
    if (newIdx < 0 || newIdx >= order.length) return;
    [order[idx], order[newIdx]] = [order[newIdx], order[idx]];
    setPrefs({ ...prefs, columnOrder: order });
  };
  const dropColumn = (sourceId: string, targetId: string, side: 'before' | 'after'): void => {
    // Auf der abgeglichenen Reihenfolge: eine nachträglich ergänzte Spalte steht
    // noch nicht in der gespeicherten Ansicht und ließe sich sonst nicht verschieben.
    const order = reorderColumns(effectiveOrder, sourceId, targetId, side);
    if (order.join(GROUP_KEY_SEP) !== prefs.columnOrder.join(GROUP_KEY_SEP)) {
      setPrefs({ ...prefs, columnOrder: order });
    }
  };
  /** Live-Vorschau beim Ziehen, ohne React-Render und ohne Persistenz. */
  const previewColumnWidth = (columnId: string, px: number): void => {
    containerRef.current?.style.setProperty(
      '--dt-cols',
      gridTemplateFor(visibleColumns, { ...columnWidths, [columnId]: px }, !!selection),
    );
  };
  const setColumnWidth = (columnId: string, px: number | null): void => {
    const next = { ...columnWidths };
    if (px == null) delete next[columnId];
    else next[columnId] = clampColumnWidth(px);
    setPrefs({ ...prefs, columnWidths: next });
  };
  const addGroupBy = (columnId: string): void => {
    if (groupBy.includes(columnId)) return;
    setPrefs({ ...prefs, groupBy: [...groupBy, columnId] });
    // Bei neuer Ebene den Expand-Zustand bewusst NICHT migrieren — alles
    // klappt frisch zu, dann arbeitet der User sich nach unten.
    setExpandedGroups(new Set());
  };
  const removeGroupBy = (columnId: string): void => {
    setPrefs({ ...prefs, groupBy: groupBy.filter((id) => id !== columnId) });
    setExpandedGroups(new Set());
  };
  const moveGroupBy = (columnId: string, dir: -1 | 1): void => {
    const order = [...groupBy];
    const idx = order.indexOf(columnId);
    if (idx < 0) return;
    const newIdx = idx + dir;
    if (newIdx < 0 || newIdx >= order.length) return;
    [order[idx], order[newIdx]] = [order[newIdx], order[idx]];
    setPrefs({ ...prefs, groupBy: order });
    setExpandedGroups(new Set());
  };
  const clearGroupBy = (): void => {
    setPrefs({ ...prefs, groupBy: [] });
    setExpandedGroups(new Set());
  };
  const setFilter = (columnId: string, value: FilterValue | undefined): void => {
    const filters = { ...prefs.filters };
    if (value == null || (
      (value.text == null || value.text === '') &&
      (value.selected == null || value.selected.length === 0) &&
      (value.bool == null)
    )) {
      delete filters[columnId];
    } else {
      filters[columnId] = value;
    }
    setPrefs({ ...prefs, filters });
  };

  const activeFilterList = activeFilters(columns, prefs.filters);
  const clearFilters = (): void => {
    setPrefs({ ...prefs, filters: {} });
  };

  // ── Export ───────────────────────────────────────────────────────────────
  // Die aktuelle Ansicht: gefilterte + sortierte Zeilen, sichtbare Spalten in
  // ihrer Reihenfolge. Bei Gruppierung in Gruppen-Reihenfolge, aber unabhängig
  // davon, welche Gruppen gerade zugeklappt sind.
  const runExport = (format: 'csv' | 'xlsx'): void => {
    const exportRows = buildRenderItems(sortedFilteredRows, groupBy, columnsById, 'all')
      .filter((i) => i.kind === 'row')
      .map((i) => i.row!);
    const table = buildExportTable(exportRows, visibleColumns);
    const base = exportFileBase(exportFileName ?? listId);
    if (format === 'csv') downloadFile(toCsv(table), `${base}.csv`, 'text/csv;charset=utf-8');
    else downloadFile(toXlsx(table, exportFileName ?? 'Export'), `${base}.xlsx`, XLSX_MIME);
  };

  // ── Render ────────────────────────────────────────────────────────────────
  // Zahnrad (Spalten-/Gruppen-Konfiguration) — mobil sitzt es in der kompakten
  // Toolbar, sonst in der Grid-Kopfzeile. Einmal gebaut, zweimal platziert.
  const gearButton = (
    <ColumnInventoryButton
      exportInfo={exportable ? {
        rowCount: sortedFilteredRows.length,
        hasColumns: visibleColumns.some((c) => c.exportable !== false),
        run: runExport,
      } : undefined}
      columns={columns}
      prefs={prefs}
      setColumnVisible={setColumnVisible}
      moveColumn={moveColumn}
      reset={reset}
      groupBy={groupBy}
      addGroupBy={addGroupBy}
      removeGroupBy={removeGroupBy}
      moveGroupBy={moveGroupBy}
      clearGroupBy={clearGroupBy}
      sortAndFilter={isMobile ? { setSort, clearSort, setFilter } : undefined}
    />
  );

  return (
    // `data-efa-list`/`data-efa-row`: Test-Markierungen für den Klicktest von efa studio.
    // Ecken wie `Card` (`rounded-md`); `overflow-hidden` schneidet Kopf- und Fußzeile
    // mit ab. Menüs und Popover hängen im Portal und bleiben davon unberührt.
    <div className="border border-[var(--color-border)] rounded-md overflow-hidden" data-efa-list={listId}>
      {searchable && (
        <div
          className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2 border-b border-[var(--color-border)]"
          style={{ background: 'var(--color-surface)' }}
        >
          <SearchInput
            value={search}
            onValueChange={setSearch}
            placeholder={searchPlaceholder}
            aria-label="In der Liste suchen"
            className="w-full sm:w-80"
          />
          {query.trim() !== '' && (
            <span className="text-xs text-[var(--color-text-muted)]" role="status">
              {sortedFilteredRows.length} von {rows.length} gefunden
            </span>
          )}
        </div>
      )}
      {/* Obere Scrollleiste: Spiegel der unteren, nur wenn das Grid überbreit ist. */}
      <TopScrollbar targetRef={containerRef} measureRef={headerRef} enabled={!isMobile} />
      {/* overflow-x-auto: ein zu breites Grid scrollt IN SICH statt das ganze
          Dokument seitwärts zu kippen (zusammen mit `min-w-min` an den Grid-Zeilen). */}
      <div
        ref={containerRef}
        className="overflow-x-auto"
        style={{ '--dt-cols': gridTemplate } as React.CSSProperties}
      >
        {/* Bulk-Bar */}
        {selection && selection.selected.size > 0 && (
          <div
            className="flex items-center gap-2 px-3 py-2 text-sm border-b border-[var(--color-border)]"
            style={{ background: 'var(--color-surface-raised)' }}
          >
            <span>{selection.selected.size} ausgewählt</span>
            <button
              type="button"
              className="text-xs underline text-[var(--color-text-muted)] hover:text-[var(--color-text-primary)]"
              onClick={() => selection.onChange(new Set())}
            >
              {/* „aufheben“, nicht „löschen“: der Knopf leert nur die Markierung.
                  Apps legen daneben oft eine echte Lösch-Aktion „Auswahl löschen“
                  in `bulkActions` — zwei gleich beschriftete Knöpfe mit
                  gegensätzlicher Wirkung (efa #348). */}
              Auswahl aufheben
            </button>
            <div className="flex-1" />
            {selection.bulkActions}
          </div>
        )}

        {/* Mobil-Toolbar: die breite Spalten-Kopfzeile passt nicht und wäre auf
            40px-Zellen ohnehin nicht bedienbar — stattdessen „Alle auswählen"
            (falls Selection) + Zahnrad (Spalten/Gruppieren/Sortieren/Reset). */}
        {isMobile ? (
          <div
            className="flex items-center gap-3 px-3 py-2 text-xs font-medium border-b border-[var(--color-border)]"
            style={{ background: 'var(--color-surface-raised)' }}
          >
            {selection && (
              <label className="flex items-center gap-2 py-2 pr-2 cursor-pointer">
                <input
                  type="checkbox"
                  className="w-5 h-5"
                  checked={allSelected}
                  onChange={toggleAll}
                  aria-label="Alle auswählen"
                />
                <span className="text-[var(--color-text-muted)]">Alle</span>
              </label>
            )}
            <div className="flex-1" />
            {gearButton}
          </div>
        ) : (
          /* Header (Desktop) */
          <div
            ref={headerRef}
            className="grid items-center min-w-min px-3 py-2 text-xs font-medium border-b border-[var(--color-border)]"
            style={{ gridTemplateColumns: 'var(--dt-cols)', background: 'var(--color-surface-raised)' }}
          >
            {selection && (
              <label className={SELECTION_CELL_CLASS}>
                <input
                  type="checkbox"
                  className={SELECTION_CHECKBOX_CLASS}
                  checked={allSelected}
                  onChange={toggleAll}
                  aria-label="Alle auswählen"
                />
              </label>
            )}
            {visibleColumns.map((col) => {
              const activeSort = prefs.sort?.columnId === col.id ? prefs.sort.direction : null;
              const filterValue = prefs.filters[col.id];
              const isFiltered = filterValue != null;
              return (
                <HeaderCell
                  key={col.id}
                  columnId={col.id}
                  label={col.label}
                  dragColumnId={dragColumnId}
                  dropSide={dropTarget?.id === col.id ? dropTarget.side : null}
                  onDragStart={() => setDragColumnId(col.id)}
                  onDragEnd={() => { setDragColumnId(null); setDropTarget(null); }}
                  onDragOverSide={(side) => {
                    if (dropTarget?.id !== col.id || dropTarget.side !== side) setDropTarget({ id: col.id, side });
                  }}
                  onDrop={(sourceId, side) => {
                    dropColumn(sourceId, col.id, side);
                    setDragColumnId(null);
                    setDropTarget(null);
                  }}
                  onResizePreview={(px) => previewColumnWidth(col.id, px)}
                  onResizeCommit={(px) => setColumnWidth(col.id, px)}
                  onResizeCancel={() => containerRef.current?.style.setProperty('--dt-cols', gridTemplate)}
                  hasCustomWidth={columnWidths[col.id] != null}
                >
                <DropdownMenu.Root>
                  <DropdownMenu.Trigger asChild>
                    <button
                      type="button"
                      className="flex items-center gap-1 min-w-0 px-1 py-0.5 hover:bg-[var(--color-surface)] text-left"
                      style={{ borderRadius: SMALL_CONTROL_RADIUS }}
                    >
                      <span className="min-w-0 truncate">{col.label}</span>
                      {activeSort === 'asc' && <ChevronUp className="w-3 h-3" />}
                      {activeSort === 'desc' && <ChevronDown className="w-3 h-3" />}
                      {isFiltered && <Filter className="w-3 h-3 signal-text-primary" />}
                    </button>
                  </DropdownMenu.Trigger>
                  <DropdownMenu.Content collisionPadding={8} className={`min-w-[220px] p-1 ${MENU_FIT_CLASS}`}>
                    {col.sortable !== false && (
                      <>
                        <DropdownMenu.Item onSelect={() => setSort(col.id, 'asc')}>
                          <ArrowUp className="w-4 h-4" />Sortieren A→Z
                        </DropdownMenu.Item>
                        <DropdownMenu.Item onSelect={() => setSort(col.id, 'desc')}>
                          <ArrowDown className="w-4 h-4" />Sortieren Z→A
                        </DropdownMenu.Item>
                        {activeSort && (
                          <DropdownMenu.Item onSelect={clearSort}>
                            Sortierung zurücksetzen
                          </DropdownMenu.Item>
                        )}
                        <DropdownMenu.Separator />
                      </>
                    )}
                    {groupBy.includes(col.id) ? (
                      <DropdownMenu.Item onSelect={() => removeGroupBy(col.id)}>
                        <Layers className="w-4 h-4" />Gruppierung aufheben
                      </DropdownMenu.Item>
                    ) : (
                      <DropdownMenu.Item onSelect={() => addGroupBy(col.id)}>
                        <Layers className="w-4 h-4" />Nach dieser Spalte gruppieren
                      </DropdownMenu.Item>
                    )}
                    <DropdownMenu.Separator />
                    {col.filter && (
                      <FilterEditor
                        column={col}
                        value={filterValue}
                        onChange={(v) => setFilter(col.id, v)}
                      />
                    )}
                    {columnWidths[col.id] != null && (
                      <DropdownMenu.Item onSelect={() => setColumnWidth(col.id, null)}>
                        <RotateCcw className="w-4 h-4" />Standardbreite
                      </DropdownMenu.Item>
                    )}
                    <DropdownMenu.Item onSelect={() => setColumnVisible(col.id, false)} variant="danger">
                      <EyeOff className="w-4 h-4" />Spalte ausblenden
                    </DropdownMenu.Item>
                  </DropdownMenu.Content>
                </DropdownMenu.Root>
                </HeaderCell>
              );
            })}
            {/* Zahnrad-Spalte: Spalten-Inventar + Gruppieren-Sektion */}
            {gearButton}
          </div>
        )}

        {/* Ohne Kopfzeile sähe man einem gespeicherten Filter sonst nicht an, dass er wirkt. */}
        {isMobile && activeFilterList.length > 0 && (
          <div
            className="flex items-start gap-3 px-3 py-2 text-xs border-b border-[var(--color-border)]"
            style={{ background: 'var(--color-surface-raised)' }}
            data-efa-active-filters
          >
            <Filter className="w-3.5 h-3.5 mt-0.5 shrink-0 signal-text-primary" aria-hidden="true" />
            <span className="flex-1 min-w-0 break-words" role="status">
              Filter aktiv: {activeFilterList.map((f) => `${f.label}: ${f.text}`).join(' · ')}
            </span>
            <button type="button" className="shrink-0 -my-2 py-2 underline" onClick={clearFilters}>
              Filter aufheben
            </button>
          </div>
        )}

        {/* Rows (ggf. gruppiert) */}
        {sortedFilteredRows.length === 0 ? (
          <div className="px-3 py-8 text-center text-sm text-[var(--color-text-muted)]">
            {query.trim() !== '' && rows.length > 0 ? `Keine Treffer für „${query.trim()}“` : 'Keine Einträge'}
          </div>
        ) : (
          buildRenderItems(sortedFilteredRows, groupBy, columnsById, expandedGroups).map((item, idx) => {
            if (item.kind === 'group') {
              const level = item.level ?? 0;
              const groupColLabel = columnsById.get(groupBy[level])?.label ?? '';
              return (
                <div
                  key={`g:${item.key}`}
                  className="px-3 py-1.5 text-xs border-b border-[var(--color-border)] cursor-pointer select-none hover:bg-[var(--color-surface-raised)]"
                  style={{
                    ...groupHeaderStyle(rowStyle ? (item.rows ?? []).map((r) => rowStyle(r)) : []),
                    paddingLeft: 12 + level * 18,
                  }}
                  onClick={() => toggleGroup(item.key!)}
                  title={item.expanded ? 'Gruppe einklappen' : 'Gruppe ausklappen'}
                >
                  <div className="flex items-center gap-2">
                    {item.expanded
                      ? <ChevronDown className="w-3.5 h-3.5 text-[var(--color-text-muted)]" />
                      : <ChevronRight className="w-3.5 h-3.5 text-[var(--color-text-muted)]" />}
                    <span className="text-[var(--color-text-muted)] uppercase text-[10px]">{groupColLabel}</span>
                    <span className="font-medium text-[var(--color-text-primary)]">{item.label}</span>
                    <span className="text-[var(--color-text-muted)]">({item.count})</span>
                  </div>
                </div>
              );
            }
            const row = item.row!;
            const key = rowKey(row);
            const isChecked = selection?.selected.has(key) ?? false;
            const ownStyle = rowStyleFor(rowStyle?.(row), isChecked);
            // Indentation der Daten-Rows passend zur letzten Gruppen-Ebene.
            const rowIndent = groupBy.length > 0 ? 12 + groupBy.length * 18 : undefined;

            // Mobil: Zeile als gestapelte Label/Wert-Karte statt Grid-Zeile. Die
            // Spaltenauswahl (Zahnrad) wirkt weiter — ausgeblendete Spalten
            // erscheinen auch in der Karte nicht.
            if (isMobile) {
              return (
                <div
                  key={`r:${String(key)}:${idx}`}
                  data-efa-row={String(key)}
                  className={`flex flex-col gap-1.5 px-3 py-3 border-b border-[var(--color-border)] ${onRowClick ? 'cursor-pointer hover:bg-[var(--color-surface-raised)]' : ''}`}
                  style={{ ...ownStyle, paddingLeft: rowIndent }}
                  onClick={() => onRowClick?.(row)}
                >
                  {selection && canSelect(row) && (
                    <label
                      className="flex items-center gap-2 self-start py-1 pr-2 cursor-pointer"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <input
                        type="checkbox"
                        className="w-5 h-5"
                        checked={isChecked}
                        onChange={() => toggleOne(key)}
                        aria-label="Zeile auswählen"
                      />
                      <span className="text-xs text-[var(--color-text-muted)]">Auswählen</span>
                    </label>
                  )}
                  {visibleColumns.map((col, i) => {
                    const content = col.cell ? col.cell(row) : formatCellValue(col, row);
                    // Die erste Spalte bleibt immer, sonst wäre eine leere Zeile eine leere Karte.
                    if (i > 0 && isEmptyCell(content)) return null;
                    return (
                      <div key={col.id} className="flex flex-wrap items-baseline gap-x-3 gap-y-0.5">
                        {col.label && (
                          <span className="shrink-0 break-words text-xs text-[var(--color-text-muted)]" style={{ width: '36%' }}>
                            {col.label}
                          </span>
                        )}
                        {/* Text bricht um, statt abgeschnitten zu werden. Was sich nicht umbrechen lässt
                            (Knöpfe nebeneinander), rutscht unter die Beschriftung auf die volle Breite. */}
                        <div className="flex-1 max-w-full text-sm [&_.truncate]:whitespace-normal" style={{ overflowWrap: 'anywhere' }}>
                          {content}
                        </div>
                      </div>
                    );
                  })}
                </div>
              );
            }

            return (
              <div
                key={`r:${String(key)}:${idx}`}
                data-efa-row={String(key)}
                className={`grid items-center min-w-min px-3 py-2 text-sm border-b border-[var(--color-border)] ${onRowClick ? 'cursor-pointer hover:bg-[var(--color-surface-raised)]' : ''}`}
                style={{
                  ...ownStyle,
                  gridTemplateColumns: 'var(--dt-cols)',
                  paddingLeft: rowIndent,
                }}
                onClick={() => onRowClick?.(row)}
              >
                {selection && (!canSelect(row) ? <div /> : (
                  <label className={SELECTION_CELL_CLASS} onClick={(e) => e.stopPropagation()}>
                    <input
                      type="checkbox"
                      className={SELECTION_CHECKBOX_CLASS}
                      checked={isChecked}
                      onChange={() => toggleOne(key)}
                      aria-label="Zeile auswählen"
                    />
                  </label>
                ))}
                {visibleColumns.map((col) => (
                  <div key={col.id} className="min-w-0 truncate">
                    {col.cell ? col.cell(row) : formatCellValue(col, row)}
                  </div>
                ))}
                <div />
              </div>
            );
          })
        )}

        {footer && (
          <div className="-mt-px px-3 py-2 text-xs text-[var(--color-text-muted)] border-t border-[var(--color-border)]">
            {footer}
          </div>
        )}
      </div>
    </div>
  );
}

/**
 * Breite der oberen Scrollleiste: die Grid-Breite, wenn sie den sichtbaren Bereich
 * übersteigt, sonst `null` (keine Leiste). 1 px Toleranz gegen Rundung bei Zoom.
 */
export function topScrollbarWidth(gridWidth: number, viewportWidth: number): number | null {
  return gridWidth > viewportWidth + 1 ? gridWidth : null;
}

/**
 * Überträgt die Scrollposition. Abweichungen ≤ 1 px (Rundung bei Zoom/HiDPI) werden
 * nicht zurückgeschrieben — sonst schreiben sich beide Leisten gegenseitig an und
 * bremsen das Nachlaufen beim Trackpad-Wischen aus.
 */
function syncScroll(from: HTMLElement, to: HTMLElement): void {
  if (Math.abs(to.scrollLeft - from.scrollLeft) > 1) to.scrollLeft = from.scrollLeft;
}

/**
 * Zweite horizontale Scrollleiste über der Tabelle, synchron zur unteren des
 * Containers. Die Breite kommt von `measureRef` (Kopfzeile, `min-w-min` = Grid-Breite)
 * per ResizeObserver — so wächst sie auch beim Ziehen einer Spaltenbreite mit, das
 * ohne React-Render nur die CSS-Variable `--dt-cols` setzt.
 */
function TopScrollbar({ targetRef, measureRef, enabled }: {
  targetRef: React.RefObject<HTMLDivElement | null>;
  measureRef: React.RefObject<HTMLDivElement | null>;
  enabled: boolean;
}): React.ReactElement | null {
  const barRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState<number | null>(null);

  useEffect(() => {
    const target = targetRef.current;
    const measured = measureRef.current;
    if (!enabled || !target || !measured || typeof ResizeObserver === 'undefined') {
      setWidth(null);
      return;
    }
    const update = (): void => setWidth(topScrollbarWidth(target.scrollWidth, target.clientWidth));
    const observer = new ResizeObserver(update);
    observer.observe(target);
    observer.observe(measured);
    update();
    const follow = (): void => {
      if (barRef.current) syncScroll(target, barRef.current);
    };
    target.addEventListener('scroll', follow, { passive: true });
    return () => {
      observer.disconnect();
      target.removeEventListener('scroll', follow);
    };
  }, [enabled, targetRef, measureRef]);

  // Erscheint die Leiste bei bereits gescrollter Tabelle, gleich auf dieselbe Position.
  useEffect(() => {
    if (barRef.current && targetRef.current) barRef.current.scrollLeft = targetRef.current.scrollLeft;
  }, [width, targetRef]);

  if (width == null) return null;
  return (
    <div
      ref={barRef}
      aria-hidden="true"
      tabIndex={-1}
      // Inline statt Tailwind: funktioniert auch, wenn die App das SDK nicht scannt.
      // minHeight: macOS-Overlay-Scrollleisten liegen ÜBER dem Inhalt — bei 1 px Höhe
      // wäre der Daumen abgeschnitten. Klassische Leisten sind ohnehin höher.
      style={{ overflowX: 'auto', overflowY: 'hidden', minHeight: 12 }}
      onScroll={() => {
        if (targetRef.current && barRef.current) syncScroll(barRef.current, targetRef.current);
      }}
    >
      <div style={{ width, height: 1 }} />
    </div>
  );
}

// ─── Kopfzeilen-Zelle: Verschieben (Griff) + Breite (rechte Kante) ──────────

/** MIME-Typ fürs Drag & Drop — fremde Drags (Dateien, Text) ignoriert die Kopfzeile. */
const DRAG_MIME = 'application/x-efa-datatable-column';

/**
 * Hält Hover- und Zieh-Zustand lokal, damit Mausbewegungen in der Kopfzeile
 * nicht die ganze Tabelle neu rendern. Layout bewusst über Inline-Styles:
 * Apps, deren Tailwind das SDK nicht scannt, erzeugen neue Klassen nicht.
 */
function HeaderCell({
  columnId, label, dragColumnId, dropSide, hasCustomWidth,
  onDragStart, onDragEnd, onDragOverSide, onDrop,
  onResizePreview, onResizeCommit, onResizeCancel, children,
}: {
  columnId: string;
  label: string;
  dragColumnId: string | null;
  dropSide: 'before' | 'after' | null;
  hasCustomWidth: boolean;
  onDragStart: () => void;
  onDragEnd: () => void;
  onDragOverSide: (side: 'before' | 'after') => void;
  onDrop: (sourceId: string, side: 'before' | 'after') => void;
  onResizePreview: (px: number) => void;
  onResizeCommit: (px: number | null) => void;
  onResizeCancel: () => void;
  children: React.ReactNode;
}): React.ReactElement {
  const cellRef = useRef<HTMLDivElement>(null);
  const [hovered, setHovered] = useState(false);
  const [resizing, setResizing] = useState(false);
  const [handleFocused, setHandleFocused] = useState(false);
  const resizeStart = useRef<{ x: number; width: number; last: number } | null>(null);
  // Zeitgeber des verzögerten onDragStart — bricht der Browser den Drag ab,
  // bevor er feuert, darf er den Zustand nicht nachträglich auf „zieht" setzen.
  const dragStartTimer = useRef<number | null>(null);
  const isDragSource = dragColumnId === columnId;

  const sideFor = (clientX: number): 'before' | 'after' => {
    const r = cellRef.current?.getBoundingClientRect();
    return r && clientX < r.left + r.width / 2 ? 'before' : 'after';
  };
  const acceptsDrag = (e: React.DragEvent): boolean =>
    dragColumnId != null && e.dataTransfer.types.includes(DRAG_MIME);

  const currentWidth = (): number => cellRef.current?.getBoundingClientRect().width ?? MIN_COLUMN_WIDTH;

  const handle = {
    onPointerDown: (e: React.PointerEvent<HTMLDivElement>): void => {
      if (e.button !== 0) return;
      e.preventDefault();
      e.stopPropagation();
      e.currentTarget.setPointerCapture(e.pointerId);
      const width = currentWidth();
      resizeStart.current = { x: e.clientX, width, last: width };
      setResizing(true);
    },
    onPointerMove: (e: React.PointerEvent<HTMLDivElement>): void => {
      const s = resizeStart.current;
      if (!s) return;
      s.last = clampColumnWidth(s.width + e.clientX - s.x);
      onResizePreview(s.last);
    },
    onPointerUp: (e: React.PointerEvent<HTMLDivElement>): void => {
      const s = resizeStart.current;
      if (!s) return;
      resizeStart.current = null;
      setResizing(false);
      if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
      // Reiner Klick ohne Bewegung legt keine feste Breite an.
      if (Math.abs(e.clientX - s.x) < 2) { onResizeCancel(); return; }
      onResizeCommit(s.last);
    },
    onPointerCancel: (): void => {
      resizeStart.current = null;
      setResizing(false);
      onResizeCancel();
    },
    onDoubleClick: (e: React.MouseEvent): void => {
      e.stopPropagation();
      if (hasCustomWidth) onResizeCommit(null);
    },
    onKeyDown: (e: React.KeyboardEvent): void => {
      if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
      e.preventDefault();
      const delta = e.key === 'ArrowLeft' ? -KEYBOARD_RESIZE_STEP : KEYBOARD_RESIZE_STEP;
      onResizeCommit(clampColumnWidth(currentWidth() + delta));
    },
  };

  const showChrome = hovered || resizing || handleFocused;
  const indicator: React.CSSProperties = {
    position: 'absolute', top: -8, bottom: -8, width: 2,
    background: 'var(--color-primary)', pointerEvents: 'none',
    [dropSide === 'before' ? 'left' : 'right']: -1,
  };

  return (
    <div
      ref={cellRef}
      data-column-id={columnId}
      style={{
        position: 'relative', display: 'flex', alignItems: 'center', minWidth: 0,
        opacity: isDragSource ? 0.4 : undefined,
      }}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onDragOver={(e) => {
        if (!acceptsDrag(e)) return;
        e.preventDefault();
        e.dataTransfer.dropEffect = 'move';
        if (!isDragSource) onDragOverSide(sideFor(e.clientX));
      }}
      onDrop={(e) => {
        if (!acceptsDrag(e)) return;
        e.preventDefault();
        const sourceId = e.dataTransfer.getData(DRAG_MIME);
        if (sourceId) onDrop(sourceId, sideFor(e.clientX));
      }}
    >
      {children}
      {/* Griff rechts in der Zelle statt links vor dem Label: so bleibt die
          Beschriftung bündig mit den Datenzellen, und der Platz rechts neben dem
          (inhaltsbreiten) Trigger ist ohnehin frei. Tastatur: Pfeile im Zahnrad. */}
      <span
        draggable
        aria-hidden
        title="Spalte verschieben"
        onDragStart={(e) => {
          e.dataTransfer.setData(DRAG_MIME, columnId);
          e.dataTransfer.effectAllowed = 'move';
          if (cellRef.current) e.dataTransfer.setDragImage(cellRef.current, 8, 8);
          // Erst nach dem dragstart-Task umrendern: ändert sich das Quell-Element
          // synchron, bricht Chrome den Drag sofort wieder ab.
          dragStartTimer.current = window.setTimeout(() => {
            dragStartTimer.current = null;
            onDragStart();
          }, 0);
        }}
        onDragEnd={() => {
          if (dragStartTimer.current != null) window.clearTimeout(dragStartTimer.current);
          dragStartTimer.current = null;
          onDragEnd();
        }}
        style={{
          position: 'absolute', right: 6, top: '50%', transform: 'translateY(-50%)',
          display: (hovered && !dragColumnId && !resizing) || isDragSource ? 'inline-flex' : 'none',
          padding: 2, cursor: 'grab', zIndex: 1,
          color: 'var(--color-text-muted)',
          background: 'var(--color-surface-raised)',
          borderRadius: SMALL_CONTROL_RADIUS,
        }}
      >
        <GripVertical style={{ width: 12, height: 12 }} />
      </span>
      <div
        role="separator"
        aria-orientation="vertical"
        aria-label={`Breite der Spalte ${label} ändern`}
        tabIndex={0}
        title="Ziehen: Breite ändern · Doppelklick: Standardbreite"
        {...handle}
        onFocus={() => setHandleFocused(true)}
        onBlur={() => setHandleFocused(false)}
        style={{
          position: 'absolute', top: -8, bottom: -8, right: -4, width: 8,
          cursor: 'col-resize', touchAction: 'none', zIndex: 2, outline: 'none',
          display: 'flex', justifyContent: 'center',
        }}
      >
        <span
          style={{
            width: 2, height: '100%',
            background: resizing || handleFocused ? 'var(--color-primary)' : 'var(--color-border)',
            opacity: showChrome ? 1 : 0,
            transition: 'opacity 120ms',
          }}
        />
      </div>
      {dropSide && <span style={indicator} />}
    </div>
  );
}

// ─── Filter-Editor (typabhängig) ─────────────────────────────────────────────

function FilterEditor<T>({
  column, value, onChange,
}: {
  column: ColumnDef<T>;
  value: FilterValue | undefined;
  onChange: (v: FilterValue | undefined) => void;
}): React.ReactElement | null {
  if (!column.filter) return null;
  const f = column.filter;

  if (f.type === 'text') {
    return (
      <div className="px-2 py-1.5 space-y-1">
        <label className="block text-xs text-[var(--color-text-muted)]">Enthält</label>
        <input
          type="text"
          value={value?.text ?? ''}
          onChange={(e) => onChange({ text: e.target.value })}
          onClick={(e) => e.stopPropagation()}
          onKeyDown={(e) => e.stopPropagation()}
          className="w-full px-2 py-1 text-xs border border-[var(--color-border)] bg-[var(--color-surface)]"
          style={{ borderRadius: SMALL_CONTROL_RADIUS }}
        />
        {value?.text && (
          <button
            type="button"
            className="text-xs underline text-[var(--color-text-muted)]"
            onClick={() => onChange(undefined)}
          >
            Filter entfernen
          </button>
        )}
      </div>
    );
  }

  if (f.type === 'multi-select') {
    const selected = new Set(value?.selected ?? []);
    return (
      <div className="px-2 py-1.5 space-y-1 max-h-[300px] overflow-auto">
        <div className="flex items-center justify-between text-xs text-[var(--color-text-muted)]">
          <button
            type="button"
            onClick={(e) => { e.preventDefault(); onChange(undefined); }}
            className="hover:text-[var(--color-text-primary)] underline"
          >
            Alle
          </button>
          <span>{selected.size > 0 ? `${selected.size} aktiv` : ''}</span>
        </div>
        {f.options.map((opt) => {
          const checked = selected.has(opt.value);
          return (
            <button
              key={opt.value}
              type="button"
              onClick={(e) => {
                e.preventDefault();
                const next = new Set(selected);
                if (checked) next.delete(opt.value);
                else next.add(opt.value);
                onChange(next.size === 0 ? undefined : { selected: Array.from(next) });
              }}
              className="flex items-center gap-2 w-full px-1 py-1 text-left text-xs hover:bg-[var(--color-surface-raised)]"
              style={{ borderRadius: SMALL_CONTROL_RADIUS }}
            >
              <span
                className="inline-flex items-center justify-center w-4 h-4 border"
                style={{
                  borderColor: 'var(--color-border)',
                  background: checked ? 'var(--color-primary)' : 'var(--color-surface)',
                  color: 'white',
                  borderRadius: CHECKBOX_RADIUS,
                  fontSize: 10,
                }}
              >
                {checked ? '✓' : ''}
              </span>
              <span>{opt.label}</span>
            </button>
          );
        })}
      </div>
    );
  }

  if (f.type === 'boolean') {
    return (
      <div className="px-2 py-1.5 space-y-1">
        <label className="block text-xs text-[var(--color-text-muted)]">Filter</label>
        <select
          value={value?.bool ?? ''}
          onChange={(e) => {
            const v = e.target.value;
            onChange(v === '' ? undefined : { bool: v as 'true' | 'false' });
          }}
          onClick={(e) => e.stopPropagation()}
          className="w-full px-2 py-1 text-xs border border-[var(--color-border)] bg-[var(--color-surface)]"
          style={{ borderRadius: SMALL_CONTROL_RADIUS }}
        >
          <option value="">– alle –</option>
          <option value="true">{f.labelTrue ?? 'Ja'}</option>
          <option value="false">{f.labelFalse ?? 'Nein'}</option>
        </select>
      </div>
    );
  }

  return null;
}

// ─── Sortieren und Filtern im Zahnrad (Handy) ────────────────────────────────

interface SortAndFilterActions {
  setSort: (id: string, direction: 'asc' | 'desc') => void;
  clearSort: () => void;
  setFilter: (id: string, value: FilterValue | undefined) => void;
}

function SortAndFilterSection<T>({ columns, prefs, setSort, clearSort, setFilter }: SortAndFilterActions & {
  columns: ColumnDef<T>[];
  prefs: ViewPrefs;
}): React.ReactElement {
  const sortable = columns.filter((c) => c.sortable !== false && c.label);
  const filterable = columns.filter((c) => c.filter);
  const direction = prefs.sort?.direction ?? 'asc';
  return (
    <div onClick={(e) => e.stopPropagation()} onKeyDown={(e) => { if (e.key !== 'Escape') e.stopPropagation(); }}>
      {sortable.length > 0 && (
        <>
          <div className="text-xs font-semibold mb-2 text-[var(--color-text-muted)] uppercase">Sortieren nach</div>
          <div className="flex items-center gap-2 px-1 mb-2">
            <select
              aria-label="Sortieren nach"
              value={prefs.sort?.columnId ?? ''}
              onChange={(e) => (e.target.value ? setSort(e.target.value, direction) : clearSort())}
              className="flex-1 min-w-0 px-1 py-2 text-xs border border-[var(--color-border)] bg-[var(--color-surface)]"
              style={{ borderRadius: SMALL_CONTROL_RADIUS }}
            >
              <option value="">– keine –</option>
              {sortable.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
            </select>
            <Button
              variant="ghost"
              title="Reihenfolge umkehren"
              disabled={!prefs.sort}
              onClick={() => prefs.sort && setSort(prefs.sort.columnId, direction === 'asc' ? 'desc' : 'asc')}
            >
              {direction === 'asc' ? <ArrowUp className="w-4 h-4" /> : <ArrowDown className="w-4 h-4" />}
              {direction === 'asc' ? 'A→Z' : 'Z→A'}
            </Button>
          </div>
        </>
      )}
      {filterable.length > 0 && (
        <>
          <div className="text-xs font-semibold mb-1 text-[var(--color-text-muted)] uppercase">Filtern</div>
          <div className="mb-2">
            {filterable.map((c) => {
              const active = filterText(c, prefs.filters[c.id]);
              return (
                <details key={c.id}>
                  <summary className="px-1 py-2 text-xs cursor-pointer">
                    {c.label}
                    {active !== null && <span className="signal-text-primary"> · {active}</span>}
                  </summary>
                  <FilterEditor column={c} value={prefs.filters[c.id]} onChange={(v) => setFilter(c.id, v)} />
                </details>
              );
            })}
          </div>
        </>
      )}
      {(sortable.length > 0 || filterable.length > 0) && <div className="border-t border-[var(--color-border)] mb-2" />}
    </div>
  );
}

// ─── Spalten-Inventar (Zahnrad) ──────────────────────────────────────────────

function ColumnInventoryButton<T>({
  columns, prefs, setColumnVisible, moveColumn, reset,
  groupBy, addGroupBy, removeGroupBy, moveGroupBy, clearGroupBy, exportInfo, sortAndFilter,
}: {
  columns: ColumnDef<T>[];
  prefs: ViewPrefs;
  setColumnVisible: (id: string, v: boolean) => void;
  moveColumn: (id: string, dir: -1 | 1) => void;
  reset: () => Promise<void>;
  groupBy: string[];
  addGroupBy: (id: string) => void;
  removeGroupBy: (id: string) => void;
  moveGroupBy: (id: string, dir: -1 | 1) => void;
  clearGroupBy: () => void;
  /** Fehlt bei `exportable={false}` — dann keine Export-Sektion. */
  exportInfo?: { rowCount: number; hasColumns: boolean; run: (format: 'csv' | 'xlsx') => void };
  /** Nur auf dem Handy: Dort fehlt die Kopfzeile mit den Spaltenmenüs. */
  sortAndFilter?: SortAndFilterActions;
}): React.ReactElement {
  const groupableCandidates = columns.filter((c) => !groupBy.includes(c.id));
  const [open, setOpen] = useState(false);
  const orderedColumns = useMemo(() => {
    const byId = new Map(columns.map((c) => [c.id, c] as const));
    return reconcileOrder(columns, prefs.columnOrder).map((id) => byId.get(id)).filter(Boolean) as ColumnDef<T>[];
  }, [columns, prefs.columnOrder]);

  return (
    <DropdownMenu.Root open={open} onOpenChange={setOpen}>
      <DropdownMenu.Trigger asChild>
        <button
          type="button"
          className="p-2.5 sm:p-1 hover:bg-[var(--color-surface)] text-[var(--color-text-muted)] justify-self-end"
          title="Spalten konfigurieren"
          style={{ borderRadius: SMALL_CONTROL_RADIUS }}
        >
          <Settings className="w-4 h-4" />
        </button>
      </DropdownMenu.Trigger>
      <DropdownMenu.Content collisionPadding={8} className={`min-w-[260px] p-2 ${MENU_FIT_CLASS}`}>
        {sortAndFilter && <SortAndFilterSection columns={orderedColumns} prefs={prefs} {...sortAndFilter} />}
        {/* Gruppieren-Sektion: aktive Ebenen mit Reihenfolge + Hinzufügen-Dropdown. */}
        <div className="text-xs font-semibold mb-2 text-[var(--color-text-muted)] uppercase">Gruppieren nach</div>
        {groupBy.length === 0 ? (
          <div className="text-xs text-[var(--color-text-muted)] italic px-1 mb-2">
            Keine Gruppierung aktiv.
          </div>
        ) : (
          <div className="mb-2 space-y-1" onClick={(e) => e.stopPropagation()}>
            {groupBy.map((id, idx) => {
              const col = columns.find((c) => c.id === id);
              return (
                <div key={id} className="flex items-center gap-2 px-1 py-1 text-xs">
                  <span className="text-[var(--color-text-muted)] w-4">{idx + 1}.</span>
                  <span className="flex-1 truncate">{col?.label ?? id}</span>
                  <button
                    type="button"
                    disabled={idx === 0}
                    onClick={() => moveGroupBy(id, -1)}
                    className="p-2 sm:p-0.5 disabled:opacity-30 hover:bg-[var(--color-surface-raised)]"
                    title="Ebene hoch"
                    style={{ borderRadius: SMALL_CONTROL_RADIUS }}
                  >
                    <ArrowUp className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    disabled={idx === groupBy.length - 1}
                    onClick={() => moveGroupBy(id, 1)}
                    className="p-2 sm:p-0.5 disabled:opacity-30 hover:bg-[var(--color-surface-raised)]"
                    title="Ebene runter"
                    style={{ borderRadius: SMALL_CONTROL_RADIUS }}
                  >
                    <ArrowDown className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() => removeGroupBy(id)}
                    className="p-2 sm:p-0.5 text-[var(--color-text-muted)] hover:text-[var(--color-danger)]"
                    title="Diese Ebene entfernen"
                    style={{ borderRadius: SMALL_CONTROL_RADIUS }}
                  >
                    <X className="w-3 h-3" />
                  </button>
                </div>
              );
            })}
            <button
              type="button"
              onClick={clearGroupBy}
              className="text-xs underline text-[var(--color-text-muted)] hover:text-[var(--color-text-primary)] px-1"
            >
              Alle aufheben
            </button>
          </div>
        )}
        {groupableCandidates.length > 0 && (
          <div
            className="mb-2 flex items-center gap-2 px-1"
            onClick={(e) => e.stopPropagation()}
          >
            <span className="text-xs text-[var(--color-text-muted)]">Ebene hinzufügen:</span>
            <select
              defaultValue=""
              onChange={(e) => {
                const v = e.target.value;
                if (v) addGroupBy(v);
                e.target.value = '';
              }}
              className="flex-1 px-1 py-0.5 text-xs border border-[var(--color-border)] bg-[var(--color-surface)]"
              style={{ borderRadius: SMALL_CONTROL_RADIUS }}
            >
              <option value="">– wählen –</option>
              {groupableCandidates.map((c) => (
                <option key={c.id} value={c.id}>{c.label}</option>
              ))}
            </select>
          </div>
        )}
        <div className="border-t border-[var(--color-border)] mb-2" />

        <div className="text-xs font-semibold mb-2 text-[var(--color-text-muted)] uppercase">Spalten</div>
        {orderedColumns.map((col, idx) => {
          const visible = isColumnVisible(col, prefs.columnVisibility);
          return (
            <div
              key={col.id}
              className="flex items-center gap-2 px-1 py-1 text-sm"
              onClick={(e) => e.stopPropagation()}
            >
              <input
                type="checkbox"
                checked={visible}
                onChange={() => setColumnVisible(col.id, !visible)}
                aria-label={`Spalte ${col.label} ${visible ? 'ausblenden' : 'einblenden'}`}
              />
              <span className="flex-1 text-xs">{col.label}</span>
              <button
                type="button"
                disabled={idx === 0}
                onClick={() => moveColumn(col.id, -1)}
                className="p-2 sm:p-0.5 disabled:opacity-30 hover:bg-[var(--color-surface-raised)]"
                title="Nach oben"
                style={{ borderRadius: SMALL_CONTROL_RADIUS }}
              >
                <ArrowUp className="w-3 h-3" />
              </button>
              <button
                type="button"
                disabled={idx === orderedColumns.length - 1}
                onClick={() => moveColumn(col.id, 1)}
                className="p-2 sm:p-0.5 disabled:opacity-30 hover:bg-[var(--color-surface-raised)]"
                title="Nach unten"
                style={{ borderRadius: SMALL_CONTROL_RADIUS }}
              >
                <ArrowDown className="w-3 h-3" />
              </button>
            </div>
          );
        })}
        {exportInfo && (
          <div className="border-t border-[var(--color-border)] mt-2 pt-2">
            <div className="text-xs font-semibold mb-1 text-[var(--color-text-muted)] uppercase">Exportieren</div>
            <div className="text-xs text-[var(--color-text-muted)] px-1 mb-1">
              Aktuelle Ansicht · {exportInfo.rowCount} {exportInfo.rowCount === 1 ? 'Zeile' : 'Zeilen'}
            </div>
            <div className="flex items-center gap-1">
              <Button
                variant="ghost"
                disabled={exportInfo.rowCount === 0 || !exportInfo.hasColumns}
                onClick={() => { exportInfo.run('xlsx'); setOpen(false); }}
              >
                <Download className="w-4 h-4" />Excel
              </Button>
              <Button
                variant="ghost"
                disabled={exportInfo.rowCount === 0 || !exportInfo.hasColumns}
                title="CSV, Trennzeichen Semikolon"
                onClick={() => { exportInfo.run('csv'); setOpen(false); }}
              >
                <Download className="w-4 h-4" />CSV
              </Button>
            </div>
          </div>
        )}
        <div className="border-t border-[var(--color-border)] mt-2 pt-2">
          <Button
            variant="ghost"
            onClick={() => { reset(); setOpen(false); }}
          >
            <RotateCcw className="w-4 h-4" />Zurücksetzen
          </Button>
        </div>
      </DropdownMenu.Content>
    </DropdownMenu.Root>
  );
}
