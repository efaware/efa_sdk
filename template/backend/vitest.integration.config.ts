import { defineConfig } from 'vitest/config';

/**
 * DB-Integrationstests gegen eine ECHTE Postgres (Docker, `test/helpers/pgDocker.ts`, Image
 * `postgres:16-alpine` = das Prod-DB-Image). Prüft SQL-Semantik, die gegen einen
 * gemockten pg-Pool wertlos wäre: Fremdschlüssel, Eindeutigkeit, JSONB, Datumsrechnung.
 *
 * Getrennt von der schnellen Suite, weil sie Docker braucht. Ein Container für die
 * ganze Suite (`globalSetup`), jede Datei bekommt eine eigene Datenbank aus einer
 * Vorlage mit dem Schema (test/helpers/pgContainer.ts). Läuft in CI und mit
 * `npm run test:integration`, nicht in `npm test`.
 *
 * Nur Standard-Stack: Der Single-Container-Stack testet gegen eine echte SQLite
 * (test/helpers/sqliteDb.ts) und löscht diese Datei samt pg*-Helfern.
 *
 * Kein HTTP-Mock und keine globalen Mocks — hier ist die DB real.
 */
export default defineConfig({
  test: {
    globals: true,
    environment: 'node',
    include: ['src/__tests__/integration/**/*.test.ts'],
    globalSetup: ['test/helpers/pgGlobalSetup.ts'],
    // Docker-Pull + Container-Boot brauchen großzügige Timeouts.
    testTimeout: 60_000,
    hookTimeout: 120_000,
    // Dateien nacheinander: Advisory-Locks gelten im ganzen Postgres, nicht je
    // Datenbank; parallele Dateien im gemeinsamen Container könnten sich blockieren.
    fileParallelism: false,
  },
});
