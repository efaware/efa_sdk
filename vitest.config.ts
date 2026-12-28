import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { defineConfig } from 'vitest/config';

/**
 * Test- + Coverage-Gate des SDK.
 *
 * `npm test`          → schnelle Suite (alles gemockt, ~1 s, hook-tauglich)
 * `npm run test:coverage` → dieselbe Suite + Coverage-Gate (so läuft die CI)
 *
 * Coverage-Standard: TESTING.md (Meta-Repo) → „Coverage-Ratchet". Zwei Ebenen:
 *  1) Globaler FLOOR knapp unter dem Ist-Stand als reiner Regressions-Schutz. Er ist
 *     niedrig, weil er auch die (noch) ungetesteten Module mitzählt — das SDK hat
 *     Tests bislang nur auf auth/health/ipc/viewPreferences/DataTable/format.
 *  2) Per-Datei-Gates auf genau diesen gezielt getesteten Modulen — hier darf die
 *     Abdeckung nicht zurückfallen.
 *
 * RATCHET: Wenn neue Tests die Abdeckung heben, diese Werte nachziehen — NIE senken.
 */

/**
 * Per-Datei-Gates auf den gezielt getesteten Modulen (jeweils knapp unter dem Ist-Stand).
 *
 * FALLE: Vitest ignoriert einen Schwellen-Key, der auf KEINE Datei matcht, vollkommen
 * still — ein Tippfehler oder eine spätere Umbenennung schaltet das Gate unbemerkt ab
 * und es bleibt für immer grün. Deshalb wird die Existenz jedes Pfads beim Laden der
 * Config geprüft und bei einem toten Key hart abgebrochen.
 */
const perFileThresholds = {
  // Ratchet SDK-Bündel Q4-2026 (efa #282/#286/#287/#290): Ist L 93.2 / S 92.6 / F 93.5 / B 90.6.
  'src/backend/auth.ts': { lines: 92, statements: 91, functions: 92, branches: 89 },
  // Provenance-Prüfung (Aufrufer, Alter, Einmaligkeit): Ist L 98.5 / S 94.7 / F 100 / B 89.1.
  'src/backend/serviceProvenance.ts': { lines: 98, statements: 94, functions: 100, branches: 88 },
  // Kein Retry bei 4xx, Timeout: Ist L 94.9 / S 89.7 / F 100 / B 84.2.
  'src/backend/serviceClient.ts': { lines: 94, statements: 89, functions: 100, branches: 83 },
  // Sicherheitskritisch (efa-Task #137): entscheidet, ob eine entwertete
  // Kernel-Sitzung in der App noch durchkommt. Ist: 100 % in allen vier.
  'src/backend/sessionStatusClient.ts': { lines: 100, statements: 100, functions: 100, branches: 95 },
  // Oberste Berechtigung efa-all (+ Alt-Key converge-admin bis Q1-2027): entscheidet
  // in jeder App über den Admin-Zugang. Ist: 100 % in allen vier.
  'src/backend/platformAdmin.ts': { lines: 100, statements: 100, functions: 100, branches: 100 },
  'src/frontend/platformAdmin.ts': { lines: 100, statements: 100, functions: 100, branches: 100 },
  'src/backend/health.ts': { lines: 100, statements: 100, functions: 100, branches: 50 },
  // Ratchet Auth-Handshake (CONVERGE_AUTH_REQUEST): Ist L 87.8 / S 85.1 / F 76 / B 80.4.
  'src/frontend/ipc.ts': { lines: 87, statements: 84, functions: 75, branches: 79 },
  // Reiter und Filter in der Adresse (2.3.0). Ist: 100 % in allen vier.
  'src/frontend/urlState.ts': { lines: 100, statements: 100, functions: 100, branches: 100 },
  'src/frontend/viewPreferences.ts': { lines: 25, statements: 22, functions: 35, branches: 28 },
  // Ratchet Export (1.22.0): Ist L 28.2 / S 28.7 / F 21.7 / B 27.7.
  'src/frontend/ui/DataTable.tsx': { lines: 28, statements: 28, functions: 21, branches: 27 },
  // CSV-/XLSX-Writer; ungetestet ist nur der DOM-Download. Ist L 93.2 / S 93.6 / F 92.3 / B 94.3.
  'src/frontend/ui/tableExport.ts': { lines: 93, statements: 93, functions: 92, branches: 94 },
  // Schalter (role="switch", Label/Erläuterung verknüpft): Ist L 100 / S 100 / F 100 / B 94.4.
  'src/frontend/ui/Switch.tsx': { lines: 100, statements: 100, functions: 100, branches: 94 },
  // Records-Ablauf (useRecords): jede Aktion löst genau ihre Anfrage aus. Ist L 100 / S 97 / F 100 / B 85.7.
  'src/frontend/ui/records.ts': { lines: 99, statements: 96, functions: 100, branches: 85 },
  'src/frontend/format.ts': { lines: 100, statements: 100, functions: 100, branches: 90 },
  // 1.30 Bausteine für Detailseiten und Rückfragen (Silo-Überarbeitung efa-ai).
  // Reine Logik voll abgedeckt; Tabs/DateTimeField: Event-Handler ohne DOM ungetestet.
  'src/frontend/ui/ConfirmDialog.tsx': { lines: 100, statements: 100, functions: 100, branches: 100 },
  'src/frontend/ui/ConfirmDeleteDialog.tsx': { lines: 100, statements: 100, functions: 100, branches: 100 },
  'src/frontend/ui/SidePanel.tsx': { lines: 100, statements: 100, functions: 100, branches: 100 },
  'src/frontend/ui/dateTimeInput.ts': { lines: 100, statements: 100, functions: 100, branches: 100 },
  // 1.32: Tastenlogik nach roving.ts verschoben (dort 100 %); in Tabs bleibt der DOM-Teil.
  'src/frontend/ui/Tabs.tsx': { lines: 63, statements: 58, functions: 63, branches: 85 },
  'src/frontend/ui/roving.ts': { lines: 100, statements: 100, functions: 100, branches: 100 },
  'src/frontend/ui/DateTimeField.tsx': { lines: 60, statements: 63, functions: 50, branches: 63 },
  // 1.32 Ausbau ui-Kit (Formulare, Overlays, Anzeige). Reine Logik (Filter, Position,
  // Dateiprüfung, Seitenzahlen) voll abgedeckt; Event-Handler ohne DOM ungetestet.
  'src/frontend/ui/overlay.ts': { lines: 48, statements: 47, functions: 47, branches: 57 },
  'src/frontend/ui/Combobox.tsx': { lines: 38, statements: 35, functions: 33, branches: 30 },
  'src/frontend/ui/FileDropzone.tsx': { lines: 74, statements: 71, functions: 54, branches: 68 },
  'src/frontend/ui/Pagination.tsx': { lines: 83, statements: 88, functions: 57, branches: 85 },
  'src/frontend/ui/Checkbox.tsx': { lines: 72, statements: 69, functions: 58, branches: 74 },
  'src/frontend/ui/RadioGroup.tsx': { lines: 90, statements: 90, functions: 66, branches: 91 },
  // 1.34 Auge im SecretInput: Render-Logik (Maske, Auge nur bei Eingabe) geprüft, Handler ohne DOM nicht. Ist L 57.9 / S 50 / F 25 / B 78.
  'src/frontend/ui/SecretInput.tsx': { lines: 57, statements: 50, functions: 25, branches: 78 },
  // 2.4: Dialog, Menü und Tooltip ohne Radix. Geprüft sind Position, Tasten, asChild und das Rendern
  // auf dem Server; Fokus, Escape und Sperre der Seite (layer.ts) brauchen einen Browser.
  'src/frontend/ui/anchor.ts': { lines: 37, statements: 37, functions: 33, branches: 71 },
  'src/frontend/ui/slot.tsx': { lines: 48, statements: 45, functions: 52, branches: 42 },
  'src/frontend/ui/menuPrimitive.tsx': { lines: 34, statements: 32, functions: 20, branches: 30 },
  'src/frontend/ui/DropdownMenu.tsx': { lines: 87, statements: 87, functions: 50, branches: 62 },
  'src/frontend/ui/Avatar.tsx': { lines: 92, statements: 87, functions: 50, branches: 100 },
};

// Die Config wird immer aus dem Paket-Root geladen (npm test läuft dort).
for (const file of Object.keys(perFileThresholds)) {
  if (!existsSync(resolve(process.cwd(), file))) {
    throw new Error(
      `vitest.config.ts: Coverage-Schwelle zeigt auf eine nicht existierende Datei: ${file}. ` +
        'Pfad korrigieren oder Eintrag entfernen — sonst wäre das Gate für dieses Modul still abgeschaltet.',
    );
  }
}

export default defineConfig({
  test: {
    globals: true,
    environment: 'node',
    include: ['test/**/*.test.ts'],
    coverage: {
      provider: 'v8',
      reporter: ['text-summary', 'lcov'],
      reportsDirectory: './coverage',
      include: ['src/**/*.{ts,tsx}'],
      // Reine Re-Export-Barrels tragen keine Logik. ACHTUNG: Vitest matcht
      // exclude-Patterns pfad-unabhängig ('backend/**' würde auch src/backend/**
      // treffen) — deshalb hier ausschließlich vollqualifizierte src-Pfade.
      exclude: ['src/**/index.ts'],
      thresholds: {
        // FLOOR — gemessener Ist-Stand 2026-08-26: L 24.74 / S 23.78 / F 23.60 / B 15.76
        lines: 23,
        statements: 22,
        functions: 22,
        branches: 14,
        ...perFileThresholds,
      },
    },
  },
});
