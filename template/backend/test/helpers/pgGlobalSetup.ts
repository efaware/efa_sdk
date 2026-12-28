import { startPostgres, type TestPostgres } from './pgDocker';
import type { TestProject } from 'vitest/node';

/**
 * Ein Postgres-Container für die ganze Integrationssuite statt einer je Testdatei
 * (Actions-Minuten, 11/2026). Die Dateien bekommen ihre eigene Datenbank über
 * `startTestDb()` (pgContainer.ts).
 */

declare module 'vitest' {
  export interface ProvidedContext {
    /** Verbindungs-URI der Wartungsdatenbank `postgres` im gemeinsamen Container. */
    pgAdminUri: string;
  }
}

let container: TestPostgres | undefined;

export default async function setup(project: TestProject): Promise<() => Promise<void>> {
  container = await startPostgres();
  const admin = new URL(container.adminUri);
  admin.pathname = '/postgres';
  project.provide('pgAdminUri', admin.toString());
  return async () => {
    await container?.stop();
  };
}
