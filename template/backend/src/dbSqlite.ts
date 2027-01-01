import fs from 'fs';
import path from 'path';
import crypto from 'crypto';

/**
 * dbSqlite.ts – SQLite-Adapter für den Single-Container-Stack.
 *
 * Stellt ein `pg.Pool`-kompatibles `query()` bereit, sodass die App-Routen und
 * `@efa-one/sdk/backend/auth` (das einen `pg.Pool` erwartet) unverändert
 * funktionieren. Der Adapter wird in `db.ts` per `as unknown as Pool` typisiert
 * und nur geladen, wenn `DB_DRIVER=sqlite` gesetzt ist.
 *
 * Was übersetzt wird, damit das Standard-Schema (PostgreSQL-SQL) läuft:
 *  - Positions-Platzhalter `$1, $2, …`  →  `?` (in Reihenfolge des Auftretens)
 *  - `NOW()`             → registrierte SQL-Funktion (ISO-Timestamp)
 *  - `CURRENT_TIMESTAMP`, `datetime('now')` → ISO-Zeit mit `Z` (siehe `isoTimestamps`)
 *  - `gen_random_uuid()` → registrierte SQL-Funktion (UUID v4)
 *  - `ON CONFLICT … DO UPDATE … EXCLUDED.col … RETURNING …` läuft nativ
 *    (SQLite ≥ 3.35, in Node enthalten).
 *
 * SQLite kommt aus Node selbst (`node:sqlite`), nicht aus einem npm-Paket. So
 * muss beim Bauen des Images nichts kompiliert und nichts nachgeladen werden;
 * ein natives Modul wie better-sqlite3 brauchte dafür Compiler und Netz.
 *
 * Grenzen (bewusst): keine pg-Array-/JSONB-Parameter. Wer im SQLite-Stack
 * strukturierte Werte speichert, serialisiert sie selbst als TEXT (JSON.stringify).
 * INTEGER-Werte jenseits von Number.MAX_SAFE_INTEGER lassen sich nicht lesen
 * (node:sqlite wirft); solche Werte (64-Bit-IDs, Nanosekunden) als TEXT speichern.
 */

type SqlValue = import('node:sqlite').SQLInputValue;

export interface QueryResult<R = unknown> {
  rows: R[];
  rowCount: number;
}

export interface SqlitePool {
  query<R = unknown>(text: string, params?: unknown[]): Promise<QueryResult<R>>;
  /** Multi-Statement-Ausführung (Schema-Init). */
  exec(sql: string): void;
  end(): Promise<void>;
  on(event: string, listener: (...args: unknown[]) => void): void;
}

/**
 * SQLite liefert für `CURRENT_TIMESTAMP` und `datetime('now')` UTC ohne Kennzeichen
 * (`2026-12-31 10:46:00`). Der Browser liest das als Ortszeit und zeigt eine bzw. zwei Stunden
 * zu wenig an. Deshalb überall ISO mit `Z`, wie bei `NOW()`. In Klammern, damit es auch als
 * Spalten-`DEFAULT` gilt. Rechnet eine Anweisung noch mit weiteren `datetime(…)`-Aufrufen, bleibt sie,
 * wie sie ist: `datetime(due_at) > datetime('now')` vergleicht Text und braucht auf beiden Seiten
 * dasselbe Format.
 */
export function isoTimestamps(sql: string): string {
  if (/\bdatetime\((?!\s*'now'\s*\))/i.test(sql)) return sql;
  return sql.replace(/\bCURRENT_TIMESTAMP\b|\bdatetime\(\s*'now'\s*\)/gi, "(strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))");
}

/** `$1, $2, …` → `?` und Parameter in Auftrittsreihenfolge umsortieren. */
function translatePlaceholders(text: string, params: unknown[]): { sql: string; values: unknown[] } {
  const values: unknown[] = [];
  const sql = text.replace(/\$(\d+)/g, (_match, n: string) => {
    values.push(params[Number(n) - 1]);
    return '?';
  });
  return { sql, values };
}

/** pg akzeptiert Typen, die node:sqlite ablehnt — hier angleichen. */
function coerce(value: unknown): unknown {
  if (value === undefined || value === null) return null;
  if (typeof value === 'boolean') return value ? 1 : 0;
  if (value instanceof Date) return value.toISOString();
  return value;
}

export function createSqlitePool(): SqlitePool {
  const file = process.env.SQLITE_PATH ?? '/app/data/app.db';
  fs.mkdirSync(path.dirname(file), { recursive: true });

  // Lazy require: der Postgres-Stack lädt diese Datei nie und soll auch
  // node:sqlite nicht laden.
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const { DatabaseSync } = require('node:sqlite') as typeof import('node:sqlite');
  const db = new DatabaseSync(file);
  db.exec('PRAGMA journal_mode = WAL');
  db.exec('PRAGMA foreign_keys = ON');

  // PostgreSQL-Funktionen, die im Standard-Schema-SQL vorkommen (case-insensitive).
  db.function('now', () => new Date().toISOString());
  db.function('gen_random_uuid', () => crypto.randomUUID());

  return {
    async query<R = unknown>(text: string, params: unknown[] = []): Promise<QueryResult<R>> {
      const { sql, values } = translatePlaceholders(isoTimestamps(text), params);
      const bound = values.map(coerce);
      const stmt = db.prepare(sql);
      // Liefert die Anweisung Spalten (SELECT, … RETURNING), werden Zeilen gelesen.
      if (stmt.columns().length > 0) {
        // node:sqlite liefert Objekte ohne Prototyp; pg liefert normale Objekte.
        const rows = stmt.all(...(bound as SqlValue[])).map((r) => ({ ...r }) as R);
        return { rows, rowCount: rows.length };
      }
      const info = stmt.run(...(bound as SqlValue[]));
      return { rows: [], rowCount: Number(info.changes) };
    },
    exec(sql: string): void {
      db.exec(isoTimestamps(sql));
    },
    async end(): Promise<void> {
      db.close();
    },
    on(): void {
      // pg.Pool kennt 'error'-Events; SQLite-In-Process braucht das nicht.
    },
  };
}
