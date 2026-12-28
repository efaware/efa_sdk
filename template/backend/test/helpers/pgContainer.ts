import { createHash, randomBytes } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { Pool } from 'pg';
import { inject } from 'vitest';

/**
 * Postgres-Helper: eigene Datenbank mit eingespieltem App-Schema und pg-Pool,
 * in einem echten Postgres (das Prod-Image `postgres:16-alpine`).
 *
 * Seit 11/2026 (Actions-Minuten) läuft für die ganze Integrationssuite **ein**
 * Container (`pgGlobalSetup.ts`, `globalSetup` in vitest.integration.config.ts).
 * Je Schema entsteht einmal eine Vorlage-Datenbank; jeder `startTestDb()`-Aufruf
 * bekommt eine eigene Kopie davon (`CREATE DATABASE … TEMPLATE`, ~0,2 s statt
 * ~4,5 s für Container-Start + Schema). Die Tests bleiben damit genauso
 * voneinander getrennt wie mit eigenem Container.
 *
 * Blueprint-Baustein (Quelle: converge-chat) — pro App identisch nutzbar; nur der
 * Pfad zur `schema.sql` ist app-spezifisch (Default: backend/src/db/schema.sql
 * relativ zu diesem File).
 */

const DEFAULT_SCHEMA_PATH = join(__dirname, '..', '..', 'src', 'db', 'schema.sql');

export interface TestDb {
  pool: Pool;
  connectionUri: string;
  /** Leert alle App-Tabellen (schnelles Reset zwischen Tests). */
  truncateAll(): Promise<void>;
  /** Schließt den Pool und löscht die Datenbank. In `afterAll` aufrufen. */
  stop(): Promise<void>;
}

function adminUri(): string {
  const uri = inject('pgAdminUri');
  if (!uri) throw new Error('pgAdminUri fehlt: Integrationstests nur mit vitest.integration.config.ts (globalSetup) starten.');
  return uri;
}

function databaseUri(name: string): string {
  const url = new URL(adminUri());
  url.pathname = `/${name}`;
  return url.toString();
}

/**
 * Vorlage je Schema-Inhalt anlegen, falls es sie noch nicht gibt. Die Sperre hält
 * parallele Dateien auseinander; scheitert das Schema, verschwindet die halbe Vorlage.
 */
async function ensureTemplate(admin: Pool, schema: string): Promise<string> {
  const name = `tpl_${createHash('sha256').update(schema).digest('hex').slice(0, 16)}`;
  const client = await admin.connect();
  try {
    await client.query(`SELECT pg_advisory_lock(hashtext('efa-test-template'))`);
    const { rowCount } = await client.query(`SELECT 1 FROM pg_database WHERE datname = $1`, [name]);
    if (rowCount) return name;
    await client.query(`CREATE DATABASE ${name}`);
    const tpl = new Pool({ connectionString: databaseUri(name), max: 1 });
    try {
      await tpl.query(schema);
    } catch (e) {
      await tpl.end();
      await client.query(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`);
      throw e;
    }
    // Kein offener Pool auf der Vorlage: CREATE DATABASE … TEMPLATE verlangt, dass niemand verbunden ist.
    await tpl.end();
    return name;
  } finally {
    await client.query(`SELECT pg_advisory_unlock(hashtext('efa-test-template'))`).catch(() => undefined);
    client.release();
  }
}

/**
 * Eigene Datenbank aus der Vorlage + Pool. In `beforeAll` aufrufen.
 */
export async function startTestDb(schemaPath: string = DEFAULT_SCHEMA_PATH): Promise<TestDb> {
  const schema = readFileSync(schemaPath, 'utf8');
  const admin = new Pool({ connectionString: adminUri(), max: 1 });
  const name = `t_${randomBytes(8).toString('hex')}`;
  try {
    const template = await ensureTemplate(admin, schema);
    await admin.query(`CREATE DATABASE ${name} TEMPLATE ${template}`);
  } finally {
    await admin.end();
  }
  const connectionUri = databaseUri(name);
  const pool = new Pool({ connectionString: connectionUri });

  async function truncateAll(): Promise<void> {
    // Alle Tabellen im public-Schema in einem Rutsch leeren; CASCADE löst FKs,
    // RESTART IDENTITY setzt Sequenzen zurück.
    const { rows } = await pool.query<{ tablename: string }>(
      `SELECT tablename FROM pg_tables WHERE schemaname = 'public'`,
    );
    if (rows.length === 0) return;
    const list = rows.map((r) => `"${r.tablename}"`).join(', ');
    await pool.query(`TRUNCATE ${list} RESTART IDENTITY CASCADE`);
  }

  async function stop(): Promise<void> {
    await pool.end();
    const drop = new Pool({ connectionString: adminUri(), max: 1 });
    try {
      await drop.query(`DROP DATABASE IF EXISTS ${name} WITH (FORCE)`);
    } finally {
      await drop.end();
    }
  }

  return { pool, connectionUri, truncateAll, stop };
}
