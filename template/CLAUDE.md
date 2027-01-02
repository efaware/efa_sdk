# efa-one App Template

efa-app-template-version: 1.31.5

## What this is

This is the standard template for apps that integrate with the efa-one portal.
It provides all infrastructure ready-built. You build business logic only.

## Rules

### The SDK is off-limits — never fork or patch it
The shared infrastructure lives in the `@efa-one/sdk` npm package, not in this repo.
Never vendor, fork, or locally patch it — changes go into the `efa-sdk` repo + a new npm
release, and the app pulls them with `npm update @efa-one/sdk`. All business logic goes
in `backend/src/` and `frontend/src/`.

What the SDK provides:
- `@efa-one/sdk/backend/auth.ts` – JWT validation, token exchange, session middleware
- `@efa-one/sdk/backend/health.ts` – health endpoints
- `@efa-one/sdk/backend/audit.ts` – audit client
- `@efa-one/sdk/backend/reporting.ts` – reporting client (events, logs, metrics, activity)
- `@efa-one/sdk/backend/notifications.ts` – notification client (fire-and-forget to kernel)
- `@efa-one/sdk/frontend/ipc.ts` – postMessage helpers for efa-one parent frame communication
- `@efa-one/sdk/backend/permissions.ts` – Boot-Push-Registrierung von Code-Permissions (Legacy-Pfad, additiv beibehalten)
- `@efa-one/sdk/backend/permissionClient.ts` – live permission lookup, Bulk-Variante (Default für bestehende Apps)
- `@efa-one/sdk/backend/permissionCheck.ts` – Single-Permission-Check mit Audit-Logging bei unbekanntem Key (optional, additiv)
- `@efa-one/sdk/backend/customPermissions.ts` – Custom Permission Objects zur Laufzeit anlegen/löschen
- `@efa-one/sdk/backend/apiRegistry.ts` – API metadata & capability registration (MCP tools)
- `@efa-one/sdk/backend/serviceDiscovery.ts` – service registry lookups with TTL cache
- `@efa-one/sdk/backend/serviceClient.ts` – app-to-app calls via efa-one gateway
- `@efa-one/sdk/backend/i18n-backend.ts` – backend i18n helper (loadLocales, t)
- `@efa-one/sdk/frontend/format` – platform-wide date/time display (`formatDate` → `01.09.2026`,
  `formatDateTime` → `01.09.2026, 11:05`, `formatTime`, `formatFileStamp`, `localeForLanguage`).
  Mandatory for every timestamp shown in the UI — `toLocaleDateString`/`toLocaleString` on a
  date is forbidden (renders `1.9.2026`, or the browser locale's `9/1/2026`) and is caught by
  the `no-restricted-syntax` ESLint gate. Spec: DESIGN_SYSTEM.md → „Datum & Uhrzeit“
- `@efa-one/sdk/frontend/DevHeader.tsx` – dev-mode header
- `@efa-one/sdk/frontend/ui` – das efa-one-Design-System-Kit (Formularfelder mit `FormField`, Dialoge, Toasts, Anzeige-Bausteine, **DataTable**; vollständige Liste unter „UI components“) + `@efa-one/sdk/frontend/ui/styles.css`
- `@efa-one/sdk/backend/userDeletions.ts` – `onUserDeleted`: Daten gelöschter Benutzer entfernen (im Scaffold verdrahtet)
- `@efa-one/sdk/frontend/viewPreferences` – Persistenz-Adapter der `DataTable` (`createViewPreferencesClient`, `useViewPreferences`)

### Abhängigkeiten: selbst schreiben ist der Normalfall

Jede Abhängigkeit ist dauerhaft Wartung, Angriffsfläche und ein Update mehr, das jemand
prüfen muss, und zwar für die ganze Lebenszeit der App. Deshalb gilt für jedes neue
npm-Paket (auch `devDependencies`) und jedes neue OS-/`apk`-Paket:

1. **Erst abwägen, ob es das Paket braucht.** Bevor du `npm install <paket>` ausführst:
   Kann das `@efa-one/sdk`, die Node-Standardbibliothek, das Web-Platform-API im Browser
   oder eine Abhängigkeit, die schon da ist, das? Lässt es sich mit **bis zu etwa 100
   Zeilen eigenem, getestetem Code** lösen? Dann schreibst du es selbst. Beispiele, die
   immer selbst geschrieben werden: Datum formatieren (SDK `format`), UUIDs
   (`crypto.randomUUID`), HTTP-Aufrufe (`fetch`), Debounce/Throttle, Deep-Clone
   (`structuredClone`), Klassennamen zusammensetzen, kleine Parser und Validierungen,
   CSV-Ausgabe, Pfad- und String-Helfer. Ein Paket lohnt sich nur, wenn es echtes
   Fachwissen bündelt, das du nicht nachbauen solltest: Kryptografie, Datenbanktreiber,
   PDF-/Office-Formate, Bildverarbeitung, Protokolle.
2. **Keine zu neuen Pakete.** Das Paket gibt es seit mindestens **90 Tagen** auf npm, und
   jede Version, die neu ins Lockfile kommt (auch transitiv), ist mindestens **7 Tage**
   alt. Frisch veröffentlichte Versionen sind der Weg, auf dem kompromittierte Pakete
   verteilt werden, bevor es einen CVE-Eintrag gibt. `backend/.npmrc` und
   `frontend/.npmrc` setzen dafür `min-release-age=7` (wirkt ab npm 11.10; ältere npm
   warnen „Unknown project config“ und ignorieren es, dann fängt es das Gate).
   Dieselben Dateien schalten Installations-Skripte fremder Pakete ab (`ignore-scripts=true`);
   die Dockerfiles kopieren sie mit, damit das auch beim Image-Bau gilt.
3. **Keine Pakete, die nicht mehr gewartet werden.** Die eingesetzte Version ist nicht
   als deprecated markiert, das GitHub-Repository ist nicht archiviert, und das letzte
   Release ist höchstens **zwei Jahre** alt.

Das Gate prüft außerdem zwei Dinge mit: **Benutzt** heißt, jede direkte Abhängigkeit wird im
Code, in einer Konfiguration oder in einem Skript verwendet. Erkennt das Skript die Verwendung
nicht, steht sie begründet in `efa.dependencyUsage`. **Obergrenze** heißt, `efa.lockfileMax`
deckelt die Einträge im Lockfile. Bringt ein Paket mehr mit, entweder das Paket weglassen oder
die Zahl im selben PR bewusst anheben (Ist-Wert plus höchstens 5).

Dazu wie bisher: **Lizenz** permissiv (Allowlist im Security-Gate, Copyleft ist
rückfragepflichtig), **Angriffsfläche** bewusst entscheiden, wenn das Paket fremde
Eingaben parst (Uploads, Feeds) oder ein natives Modul ist.

**Begründung im `package.json`.** Jede direkte Abhängigkeit, die nicht schon das Template
mitbringt, steht mit einem Satz in `package.json` → `efa.dependencyReasons`: wofür, und
warum es nicht mit eigenem Code geht. Fehlt der Eintrag, ist das Gate rot. Nimm die
Abhängigkeit wieder heraus, wenn dir keine ehrliche Begründung einfällt.

```json
"efa": {
  "dependencyReasons": {
    "pdf-lib": "PDF-Export der Prüfberichte mit Formularfeldern; das PDF-Format selbst zu schreiben wäre ein eigenes Projekt."
  },
  "dependencyExceptions": {},
  "lockfileMax": { "total": 288, "production": 107 }
}
```

**Datei-Uploads** brauchen kein Paket (`multer` gehört seit Template 1.28.0 nicht mehr dazu).
Node zerlegt Multipart selbst, Express begrenzt vorher die Größe. Nach dem Auth-Guard
einhängen, denn die Datei liegt im Speicher (also für einzelne Dateien bis etwa 20 MB):

```ts
const readBody = express.raw({ type: 'multipart/form-data', limit: '10mb', inflate: false }); // zu groß → 413 als JSON (middleware/errors.ts)

router.post('/', requireAuth, readBody, async (req, res) => {
  const headers = { 'content-type': req.headers['content-type'] ?? '' };
  const form = await new Response(req.body, { headers }).formData().catch(() => null);
  const file = form?.get('file');
  if (!(file instanceof File)) return res.status(400).json({ error: 'Datei fehlt' });
  const data = Buffer.from(await file.arrayBuffer());
  // Typ am Inhalt prüfen (file.type kommt vom Client) und unter eigenem Namen ablegen, nie unter file.name.
});
```

Heißt `Response` in der Datei schon der Typ aus `express`, `globalThis.Response` schreiben.

**Ausnahmen** stehen begründet in `efa.dependencyExceptions` (Schlüssel `paket` oder
`paket@version`), z. B. ein Paket ohne Release seit zwei Jahren, das trotzdem fertig und
unverzichtbar ist, oder ein dringender Sicherheitsfix, der jünger als 7 Tage ist (dann
einmalig `npm install <paket>@<version> --min-release-age=0`). Eine Ausnahme ist die
Ausnahme: zuerst den Ersatz durch eigenen Code prüfen. Für Versionsalter und Herkunft gilt
nur `paket@version`, damit die nächste Version wieder geprüft wird. Das Template selbst braucht keine.

**Statt dieser Pakete.** Der Ersatz liegt schon in der Vorlage oder im SDK oder ist schnell
geschrieben. Viele davon haben die efa-one-Apps nachträglich wieder ausgebaut, eine neue App
nimmt sie gar nicht erst auf:

| Statt | Nimm |
|---|---|
| `@radix-ui/*`, `sonner`, `react-select`, `react-day-picker` | Bausteine aus `@efa-one/sdk/frontend/ui` (`Dialog`, `DropdownMenu`, `Popover`, `Tooltip`, `Tabs`, `useToast`, `Select`, `Combobox`, `DateTimeField` …), reines Datum mit `<input type="date">` |
| `@tanstack/react-table`, `ag-grid` | `DataTable` aus `@efa-one/sdk/frontend/ui` (Sortieren, Filtern, Export) |
| `i18next`, `react-i18next` | `frontend/src/lib/i18n.tsx` (siehe „Mehrere Sprachen“). SDK-Funktionen immer aus dem Einzelmodul importieren (`@efa-one/sdk/frontend/ui`, `…/platformAdmin`), nie aus `@efa-one/sdk/frontend`: Dieser Einstieg lädt `i18next` mit |
| `date-fns`, `dayjs`, `moment` | Anzeige: `@efa-one/sdk/frontend/format`; Rechnen: `Date` und `Intl` in einer eigenen kleinen Funktion |
| `axios`, `node-fetch`, `got` | `fetch` |
| `react-hook-form`, `formik`, `zod`, `yup` | `useState`/`useRecords` mit `FormField` (`error`); im Backend eine eigene Prüffunktion je Route |
| `zustand`, `redux`, `@tanstack/react-query` | React-State, Context und ein eigener Lade-Hook |
| `clsx`, `tailwind-merge`, `class-variance-authority` | Template-String oder `[a, b && c].filter(Boolean).join(' ')` |
| `lodash`, `uuid`, `nanoid`, `dotenv` | Sprachmittel, `crypto.randomUUID()`, `env_file` in der Compose |
| `papaparse`, `csv-parse`, `xlsx` (nur Export) | Schreiben: `toCsv`, `toXlsx`, `downloadFile` aus `@efa-one/sdk/frontend/ui`; CSV lesen: eigener kleiner Parser mit Test (Anführungszeichen, Trennzeichen, Zeilenumbruch im Feld) |
| `@fontsource/*`, Google Fonts | die Schrift der Vorlage (`font-family` in `src/index.css`), keine Webfonts |
| `cors`, `cookie-parser` | `backend/src/middleware/cors.ts`, `cookies.ts` |
| `multer`, `busboy` | `express.raw` + `Response.formData()` (siehe oben „Datei-Uploads“) |
| `better-sqlite3` | `node:sqlite` über `backend/src/dbSqlite.ts` |
| `winston`, `pino`, `morgan` | eine Zeile JSON über `console.log`, wie `log()` in `backend/src/index.ts` |
| `node-cron` | `setInterval` mit eigener Fälligkeitsprüfung (siehe „Tägliche Aufgaben“) |
| `supertest`, `msw`, `@testcontainers/postgresql` | `testRequest`, `mockHttp`, `pgContainer`/`pgDocker` in `backend/test/helpers/` |
| `ts-node`, `tsx`, `nodemon`, `tsconfig-paths` | `backend/scripts/ts-register.cjs` mit `node --watch` (`npm run dev`) |

Nicht selbst schreiben: Verschlüsselung und Signaturen (dafür `node:crypto`), das Bereinigen von
fremdem HTML und Dateiformate wie PDF, Word und Excel. Dort ist ein gepflegtes Paket richtig.

**Prüfen:** `node scripts/check-deps.mjs` (lokal gegen `origin/main`, auch Teil von
`scripts/ci-local.sh`). In CI läuft dieselbe Prüfung im Security-Gate
(`.github/workflows/security.yml`, Step „Abhängigkeits-Regeln“): am PR gegen die Base,
wöchentlich nur die Wartung, damit verwaiste Pakete auffallen. Dependabot-PRs prüft es
ohne Versionsalter, weil dessen Cooldown (7 Tage) schon greift. Eigene Pakete
(`@efa-one/*`) sind von den Altersregeln ausgenommen.

Keine `DEPENDENCIES.md` pflegen — Versionen, Transitive und Hashes stehen im
`package-lock.json`, die Begründung im `package.json`. CVEs und Lizenzen prüfen
Dependabot, Trivy und `scripts/check-licenses.mjs` automatisch; ohne die Workflows deckt
`scripts/ci-local.sh` dieselben Prüfungen lokal ab.

#### `overrides` in `backend/package.json` — warum, und wann sie wieder weg darf

`package.json` kennt keine Kommentare, deshalb steht die Begründung hier. Ein
`overrides`-Eintrag ist immer eine **bewusste Abweichung von dem, was ein Paket
selbst verlangt** — er gehört dokumentiert, sonst wird er später entweder blind
entfernt (Lücke kommt zurück) oder ewig mitgeschleppt.

Derzeit hat die Vorlage **keine** `overrides`. Der frühere Eintrag `qs: ^6.16.0` (express 4 pinnte
`~6.15.1`, die qs-Advisories GHSA-4mjr-xmp4-gh2g und GHSA-x5fp-wj9c-mxmx waren dort nicht
erreichbar) ist mit express 5 entfallen (Template 1.22.0): express 5.3 verlangt selbst `qs ^6.16.0`.
Kommt ein Override dazu, hier als Tabelle mit Override, Grund und „Weg, sobald …“ eintragen.

Vor dem Entfernen eines Overrides immer prüfen, ob das ursprüngliche Problem wirklich
behoben ist — `npm ls qs` zeigt die aufgelöste Version, `npm audit` die Advisories.

### Auth is handled – do not re-implement it
- Frontend: use `useConvergeAuth()` hook → provides `{ user, theme, isReady }`
- Backend: protect routes with `requireAuth` / `requireAdmin` from `./middleware/auth`
- Cookie-based session is managed by `@efa-one/sdk/backend/auth.ts` via the exchange endpoint
- The SDK reads the session from `req.cookies`. `readCookies` from `./middleware/cookies`
  fills it and must stay in `index.ts` before the routes (`app.use(readCookies)`); the first
  value wins when a cookie name appears twice. Do not add `cookie-parser` back.

### API calls use credentials: include
All frontend fetch calls go through `apiFetch()` in `src/api.ts`.
Never add Authorization headers – the httpOnly cookie handles auth automatically.

### Cross-app integrations use efa-one Registry
- Always resolve other app backends via efa-one service discovery (`/api/registry/resolve/:serviceKey`)
- Never hardcode internal Docker hosts (e.g. `http://service:3000`) in business code
- Use stable `service_key` contracts between apps
- Prefer `@efa-one/sdk/backend/serviceDiscovery.ts` for registry lookups + short-lived cache

### Mandatory Workflow for Cursor + Claude Code
For cross-app requirements, follow this order and do not skip steps:
1. Ask the required intake questions (see `docs/ARCHITECTURE.md`, section "Implementation Intake")
2. Collect and confirm target `service_key` values
3. Resolve targets via efa-one Registry only
4. If registry/OpenAPI data is missing, ask follow-up questions and stop implementation assumptions
5. Implement only after intake answers and registry data are complete

Failure policy:
- No registry entry or missing OpenAPI data for required operations means blocker.
- Do not invent endpoint paths.
- Do not accept manual host/port fallback outside registry.

### Dev routes are automatically disabled in production
The `/dev/token` route (login without efa one) only registers when
`ENVIRONMENT=development` is set explicitly **and** `NODE_ENV` is not `production`
(`backend/src/index.ts`, plus a second guard in `routes/dev.ts`). Unset or any other
`ENVIRONMENT` value keeps it off, so an instance whose `.env` lacks `ENVIRONMENT` never
serves it. Both Dockerfiles set `NODE_ENV=production`, so a built image never serves it,
even when an older `.env` still carries `ENVIRONMENT=development`. `.env.example` ships
`ENVIRONMENT=production`, and the frontend nginx answers `/dev/` with 404. Locally
`/dev/token` is reached only through `npm run dev` (Vite proxy). Never loosen this check.

### Zugangsdaten fremder Dienste nie in die `.env` (Pflicht, seit 21.12.2026)

API-Keys, Tokens, Passwörter und Client-Secrets, mit denen die App einen fremden Dienst
anspricht (ERP, Hausverwaltungssoftware, Mailserver, KI-Key aus dem Portal), sind
**Einstellungen der App**, keine Umgebungsvariablen:

- Ein Admin trägt sie auf der Einstellungsseite hinter dem Zahnrad ein (Eingabe mit
  `SecretInput`, siehe „API-Keys / Passwörter“). Gespeichert in der App-DB, verschlüsselt mit
  Node `crypto` (AES-256-GCM). Nur der Schlüssel dafür ist Technik und steht in der `.env`.
- Die API gibt den Wert nie zurück, nur „gesetzt: Ja/Nein“ und wann und von wem. Setzen und
  Entfernen nur mit Admin-Recht, protokolliert ohne den Wert.
- Wo der Dienst es erlaubt: den Zugang vor dem Speichern mit einer lesenden Anfrage prüfen
  und nur ein gültiges Token speichern; dazu „Verbindung prüfen“ und „Entfernen“.
- **Nie** als Variable in `.env`/`.env.example` (auch nicht leer oder mit `# @pflicht`),
  nie als Deploy-Override, nie fest im Code, nie im Chat erfragen. Fehlt der Zugang, zeigt die
  App einen Hinweis auf die Einstellungen (oder arbeitet mit Testdaten), statt zu scheitern.
- Bestands-Apps mit solchen Variablen ziehen sie beim nächsten Anfassen in die Einstellungen
  um und entfernen sie aus `.env.example`.

Grund: Die `.env` schreibt der Deployer bei jedem Update neu, ändern geht nur mit
Server-Zugriff, und Werte darin landen im Klartext auf der Platte und in Backups.

### CI/CD ist nicht deine Aufgabe — außer der User verlangt es ausdrücklich
Eine App braucht für efa one **keine CI/CD-Pipeline**. Die einzige Voraussetzung fürs
Installieren: Container-Images aus den mitgelieferten Dockerfiles liegen in einer Registry,
die die Instanz lesen darf (siehe README → „Ausliefern"). Wie die Images dorthin kommen
(mitgelieferter `docker-image.yml`, eigene Pipeline oder `docker build` + `docker push`),
entscheidet der Betreiber des Repos.

Deshalb:
- **Keine Workflows anlegen, erweitern oder „vervollständigen"**, keine Branch-Protection,
  kein Dependabot, kein Auto-merge, keine Signatur-Einrichtung vorschlagen oder umsetzen,
  solange der User nicht ausdrücklich danach fragt.
- Die Dateien unter `.github/` sind der **interne Qualitätsstandard von efa one** für die
  eigenen Apps und für alle anderen eine **Empfehlung**. Sie dürfen bleiben, angepasst oder
  gelöscht werden — nichts davon prüft efa one beim Installieren.
- Was zählt, ist lokal prüfbar: `npm test`, `npm run typecheck`, `npm run lint`,
  `docker compose up -d --build`; `scripts/ci-local.sh` als empfohlener Sicherheits-/Lizenz-Check.

### ESLint ab dem ersten Commit

`backend/eslint.config.mjs` und `frontend/eslint.config.mjs` bringen die Baseline der
efa-one-Apps mit (`@eslint/js` + `typescript-eslint`, im Frontend dazu
`eslint-plugin-react-hooks`): echte Bugs sind `error`, Stilfragen `warn`. Pflicht ist der
`no-restricted-syntax`-Block gegen `toLocaleDateString`/`toLocaleTimeString`/
`toLocaleString()` auf Datumswerten (DESIGN_SYSTEM.md → „Datum & Uhrzeit“): im Frontend
über `@efa-one/sdk/frontend/format`, im Backend über `Intl.DateTimeFormat` mit expliziten
`2-digit`-Optionen. `npm run lint` (in `backend/` und `frontend/`) muss fehlerfrei
sein, der Build-Check-Workflow prüft es. Den Block nicht entfernen; typescript-eslint
braucht TypeScript < 6.1, deshalb bleibt `typescript` exakt auf `6.0.3`.

### Tests: die mitgelieferte Basis erweitern, nicht ersetzen

Das Scaffold kommt mit einer **laufenden Testsuite** — `npm test` ist ab dem ersten
Commit grün, es gibt kein `--passWithNoTests`. (Für die efa-one-eigenen Apps gilt
zusätzlich die interne `TESTING.md`; hier nur, was für diese App-Vorlage gilt.)

| Ort | Inhalt |
|---|---|
| `backend/test/helpers/` | geteilte Bausteine: `sqliteDb` (echte Temp-SQLite aus `schema.sqlite.sql`), `pgContainer` (eigene Datenbank in einem echten Postgres, startet es über `pgDocker`), `testApp` (Express-App um einen Router), `testRequest` (HTTP-Aufrufe gegen eine Express-App, Schreibweise wie `supertest`), `mockHttp` (Antworten fremder Dienste, Schreibweise wie `msw`), `session` (`loginAs`: angemeldete Anfragen mit bestimmten Rechten) |
| `backend/test/factories/` | typsichere Factories für Domänenobjekte |
| `backend/src/__tests__/unit/` | reine Logik, I/O gemockt |
| `backend/src/__tests__/routes/` | HTTP-Aufrufe (`testRequest`) gegen den echten Router-Stack |
| `backend/src/__tests__/integration/` | SQL gegen ein echtes Postgres (nur Standard-Stack, braucht Docker) |

**`backend/test/**` liegt bewusst außerhalb `src/`** und ist in `tsconfig.json`
ausgeschlossen — Testcode darf nie im `dist/` landen. Weil Vitest per esbuild
transpiliert und dabei **nicht** typprüft, gibt es dafür `tsconfig.test.json` und
`npm run typecheck:test` (im Backend). Beides mitziehen, wenn du Testverzeichnisse verschiebst.

Drei Kommandos:

```bash
npm test                 # schnell, alles gemockt
npm run test:coverage    # dieselbe Suite + Coverage-Schwellen
npm run test:integration # SQL gegen ein echtes Postgres (Standard-Stack, braucht Docker)
```

Ruft die App andere Dienste auf, beantwortet `mockHttp` diese Aufrufe:

```ts
import { http, HttpResponse, setupServer } from '../../../test/helpers/mockHttp';

const server = setupServer(http.get('*/v1/models', () => HttpResponse.json({ data: [] })));
beforeAll(() => server.listen());        // jeder Aufruf ohne Handler ist ein Fehler, außer an localhost
afterEach(() => server.resetHandlers());
afterAll(() => server.close());
```

Geschützte Routen testet `loginAs` aus `test/helpers/session`. Der Helfer spielt den Kernel für
Sitzung und Rechte und muss der **erste Import** sein: Das SDK merkt sich `fetch` und
`CONVERGE_GATEWAY_URL` beim Laden, deshalb erreicht `mockHttp` diese Aufrufe nicht (Antwort 503).

```ts
import { loginAs } from '../../../test/helpers/session'; // vor den Routen
import request from '../../../test/helpers/testRequest';

const chef = loginAs({ permissions: ['efa_myapp.admin'] });
await request(app).delete('/api/items/1').set('Cookie', chef.cookie); // ohne das Recht: 403
```

Im **Single-Container-Stack** entfallen `vitest.integration.config.ts`, das Skript
`test:integration`, `src/__tests__/integration/` und die Helfer `pgContainer`, `pgGlobalSetup`
und `pgDocker`. Dort testet `sqliteDb` gegen eine echte SQLite.

**Coverage-Ratchet:** In `vitest.config.ts` steht ein globaler Floor plus Per-Datei-Gates
auf den dicht getesteten Modulen. Wenn deine Tests die Abdeckung heben, **zieh die Werte
nach — senke sie nie.** Neue kritische Module bekommen sofort ein eigenes Per-Datei-Gate.
Ein Schwellen-Key, der auf keine Datei mehr passt, würde von Vitest **still ignoriert**;
dagegen steht ein `existsSync`-Guard in der Config, der beim Laden hart abbricht.

Was die mitgelieferten Tests abdecken (und warum genau das): den SQLite-Adapter
(`dbSqlite.ts` — die Datei mit der meisten echten Logik, inkl. `$n`→`?`-Übersetzung),
die Treiberwahl in `db.ts`, die Cookie-Middleware (`middleware/cookies.ts`, auch im
Durchstich Exchange → `requireAuth`), den Token-Exchange gegen eine echte SQLite und die
Health-/OpenAPI-/Dev-Routen. Reine SDK-Fassaden (`middleware/auth.ts`, `audit.ts`)
bekommen nur einen Export-Flächen-Test — ihr Verhalten gehört ins SDK, nicht hierher.

### Mehrere Sprachen: `frontend/src/lib/i18n.tsx`

Eine rein deutsche App braucht keine Übersetzungsfunktion: Texte direkt in den Code schreiben,
`frontend/src/lib/i18n.tsx` samt Test und dem Eintrag in `frontend/vitest.config.ts` löschen,
ebenso `APPINFO.en.md`. Bei mehreren Sprachen liegt alles schon da, ohne `i18next`:

```tsx
// src/i18n.ts — Texte in src/locales/de.json und en.json
import { isFromPlatformParent } from '@efa-one/sdk/frontend/ipc';
import { createI18n } from './lib/i18n';
import de from './locales/de.json';
import en from './locales/en.json';

export const i18n = createI18n('de', { de, en });

// Der Kernel schickt die Sprache des Benutzers mit der Anmeldung.
window.addEventListener('message', (event) => {
  if (!isFromPlatformParent(event) || event.data?.type !== 'CONVERGE_AUTH') return;
  if (typeof event.data.language === 'string') void i18n.changeLanguage(event.data.language);
});

// src/main.tsx
<I18nProvider i18n={i18n}><App /></I18nProvider>

// In Komponenten: Platzhalter {{name}}, Ein-/Mehrzahl über count (Schlüssel …_one / …_other)
const { t } = useTranslation();
t('auftrag.anzahl', { count });
```

Fehlt ein Text in der gewählten Sprache, erscheint der deutsche, fehlt auch der, der Schlüssel.
Kommen Texte aus dem Backend (Fehlermeldungen), dort `loadLocales` und `t` aus
`@efa-one/sdk/backend/i18n-backend` nehmen: `loadLocales(path.join(__dirname, 'locales'))` beim
Start, Dateien in `backend/src/locales/` (die Dockerfiles kopieren den Ordner mit). `t` kann dort
nur flache Schlüssel, keine Platzhalter und keine Ein-/Mehrzahl. Braucht eine Meldung das, schickt
das Backend einen Fehlercode mit Werten, und die Oberfläche übersetzt.

Die festen Texte der SDK-Bausteine (`DataTable`: „Exportieren“, „Spalten konfigurieren“, `Dialog`:
„Schließen“) gibt es bisher nur auf Deutsch. Dem User das bei mehreren Sprachen vorab sagen.

### Tägliche Aufgaben (Löschfristen, Erinnerungen, Berichte)

Ohne Paket: stündlich prüfen, ob die Aufgabe heute schon lief, den letzten Lauf in der Datenbank
merken. So holt die App nach einem Neustart Versäumtes nach und läuft nie doppelt am selben Tag.

```ts
// schema.sql / schema.sqlite.sql: CREATE TABLE IF NOT EXISTS job_runs (name VARCHAR PRIMARY KEY, last_day VARCHAR NOT NULL);
const today = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Berlin' }).format(new Date()); // 2027-06-30

const running = new Set<string>(); // ein Lauf kann länger dauern als die Stunde bis zur nächsten Prüfung

export async function runDaily(name: string, job: () => Promise<void>): Promise<void> {
  if (running.has(name)) return;
  running.add(name);
  try {
    await runIfDue(name, job);
  } finally {
    running.delete(name);
  }
}

async function runIfDue(name: string, job: () => Promise<void>): Promise<void> {
  const day = today(); // vor dem Lauf, sonst fällt nach einem Lauf über Mitternacht der nächste Tag aus
  const { rows } = await pool.query<{ last_day: string }>('SELECT last_day FROM job_runs WHERE name = $1', [name]);
  if (rows[0]?.last_day === day) return;
  await job(); // wirft sie, bleibt der Tag offen und die nächste Stunde versucht es erneut
  await pool.query(
    'INSERT INTO job_runs (name, last_day) VALUES ($1, $2) ON CONFLICT (name) DO UPDATE SET last_day = excluded.last_day',
    [name, day],
  );
}

// src/index.ts, nach initDb()
const tick = () => runDaily('cleanup', deleteOldEntries).catch((err) => log('error', 'Job failed', { err: String(err) }));
void tick();
setInterval(tick, 60 * 60 * 1000).unref();
```

Die Aufgabe selbst muss einen abgebrochenen Lauf vertragen, denn der nächste fängt von vorn an.

## Stack-Varianten: Standard (3 Container) vs. Single-Container

Eine App wählt **eine** von zwei Stack-Varianten. Beide werden von der Plattform
**identisch** verarbeitet (Discovery, Gateway-Routing, Auth, Reporting) — die
Wahl betrifft nur Container-Zuschnitt und Datenbank.

| | **Standard-Stack** | **Single-Container-Stack** |
|---|---|---|
| Container | frontend + backend + database (3) | backend (1) |
| Datenbank | PostgreSQL (eigene Instanz) | SQLite-Datei im Volume |
| `DB_DRIVER` | `postgres` (Default) | `sqlite` |
| Compose | `docker-compose.yml` | `docker-compose.single.yml` |
| Dockerfile(s) | `backend/Dockerfile` + `frontend/Dockerfile` | `Dockerfile.single` |
| Schema | `backend/src/db/schema.sql` | `backend/src/db/schema.sqlite.sql` |
| Build-Workflow (optional) | `.github/workflows/docker-image.yml` | `…/docker-image.single.yml` (umbenennen) |
| SPA-Auslieferung | Frontend-nginx | Backend via `express.static` (`SERVE_STATIC=true`) |

**Wann welche Variante? (verbindliche Entscheidungsregel)**

Nimm **Single-Container + SQLite**, wenn **alle** zutreffen:
- Die App ist **kein System-of-Record für Stammdaten**, die andere Apps/Prozesse als Quelle nutzen.
- Kleines bis mittleres Datenvolumen, überwiegend **einzelne Schreiber** (kein hoher Schreib-Parallelismus — SQLite serialisiert Writes).
- Keine komplexen relationalen Auswertungen, keine JSONB-/Volltext-Indizes, kein Reporting direkt auf der DB.
- Kein absehbares Wachstum in eine der obigen Richtungen.

Nimm **Standard-Stack + PostgreSQL**, wenn **eines** zutrifft:
- Die App hält **Stammdaten** (Mitarbeiter, Kunden, Artikel …) oder ist deren Quelle.
- Hohe Schreib-Concurrency, große Datenmengen oder **komplexe Queries** (Joins, JSONB, Volltext).
- Reporting/Analytik direkt auf der App-DB.
- Absehbares Wachstum dorthin.

> Im Zweifel **PostgreSQL**: eine spätere Migration SQLite → PostgreSQL ist Aufwand,
> der umgekehrte Weg meist unnötig. Faustregel: „Hält die App komplexe Stammdaten
> oder bildet komplexes Verhalten ab? → 3 Container + PostgreSQL. Sonst → 1 Container + SQLite."

**Wie es technisch funktioniert (keine Kernel-Änderung nötig):**
- `backend/src/db.ts` schaltet anhand `DB_DRIVER` zwischen echtem `pg.Pool` und einem
  `pg.Pool`-kompatiblen SQLite-Adapter (`backend/src/dbSqlite.ts`). **Das `@efa-one/sdk`
  bleibt unangetastet** — `@efa-one/sdk/backend/auth` erwartet einen `pg.Pool`, der Adapter erfüllt diesen
  Vertrag (übersetzt `$n`→`?`, registriert `NOW()`/`gen_random_uuid()`, nutzt nativ
  `ON CONFLICT … RETURNING`). App-/Business-Code importiert nur `pool` und sieht keinen Unterschied.
- Single-Container: ein Image bedient SPA + `/api` + `/health` auf Port **3001**. Die
  Plattform erkennt den Service über das Label `com.docker.compose.service=backend`; da kein
  `frontend`-Service existiert, fällt `registrySync` auf den backend-Container zurück und das
  Gateway routet `/apps/{serviceKey}/` → `backend:3001` (Prefix wird weggerewritet). Genau
  deshalb **muss** das Backend die SPA selbst ausliefern (`SERVE_STATIC=true`).
- SQLite-Daten liegen im Volume `app-data` unter `/app/data/app.db`. Backup = Volume/Datei.
  Kein `app-internal`-Netz, kein DB-Container.

**Beim Umstieg auf den Single-Container-Stack** (oder beim Scaffolding einer Single-Container-App):
- `docker-compose.single.yml` als `docker-compose.yml` verwenden, die 3-Container-Variante entfernen.
- Falls der mitgelieferte Build-Workflow genutzt wird: `.github/workflows/docker-image.single.yml`
  → `docker-image.yml` umbenennen, die alte löschen (sonst doppelter Build beim Tag-Push).
- `schema.sqlite.sql` pflegen (SQLite-Dialekt: TEXT-IDs, Zeitstempel als ISO mit `Z`, nie `CURRENT_TIMESTAMP`); `schema.sql`
  kann entfernt werden. Strukturierte Werte selbst als TEXT serialisieren (kein JSONB).

## How auth works

```
App → postMessage CONVERGE_AUTH_REQUEST (sobald sie zuhört) → efa-one → CONVERGE_AUTH { token }
  → useConvergeAuth hook → POST /api/auth/exchange
  → httpOnly app_session cookie set
  → all requests use credentials: 'include'
```

In local dev (not in iframe + ENVIRONMENT=development):
```
GET /dev/token → mock JWT → same exchange flow
```

### `app_session` ist an die Kernel-Sitzung gebunden (ab `@efa-one/sdk` 1.17.0)

Vorher lebte `app_session` pauschal 8 h ab Exchange und wusste nichts vom Kernel:
nach Kernel-Logout, Passwortwechsel, Sperre oder Kernel-Neustart blieb der
App-Zugriff bis zu 8 h bestehen („Lifetime-Drift", efa-Task #137). Jetzt:

- **Exchange:** das Kernel-Token muss eine `jti` tragen (sonst 401). Das Cookie
  bekommt `kernelJti` + `kernelIat` (neue Pflichtfelder in `SessionPayload`) und
  läuft **genau so lange wie das Kernel-Token** (`exp` und Cookie-`Max-Age`).
- **`requireAuth`** fragt nach dem HS256-Verify bei jedem Request den Live-Status
  beim Kernel ab (`GET /api/internal/sessions/:jti/status` über `converge_access`,
  `sessionStatusClient.ts`). Cache pro Sitzung: aktiv 30 s, entwertet bis zum
  Sitzungsende. Eine Entwertung wirkt in der App also spätestens nach 30 s.
  Alle Guards (`requireAdmin`, `requirePermission`, `requireAdminOrPermission`,
  `requireInternalOrAuth`, `requireInternalOrAdminOrPermission`,
  `GET /api/auth/permissions`) laufen darüber; der Provenance-Pfad
  (`X-Service-Token`) bleibt ohne Sitzungsprüfung.

| Situation | Antwort |
|---|---|
| Sitzung aktiv | `next()` |
| Kernel meldet entwertet (`session_revoked`/`server_restarted`) | `401 { error: 'Session revoked' }` |
| Alt-Sitzung von SDK < 1.17 (ohne `kernelJti`) | `401 { error: 'Session invalid or expired' }` |
| Kernel nicht erreichbar / Endpoint fehlt | `503 { error: 'Session service unavailable' }` (fail-closed) |

> **Pflicht: ein Kernel mit dem Endpoint `GET /api/internal/sessions/:jti/status`.**
> Gegen einen älteren Kernel beantwortet `requireAuth` **jeden** authentifizierten
> Request mit 503 — die App ist dann unbenutzbar. Also immer erst den Kernel
> ausrollen, dann Apps mit SDK 1.17.

**Im Frontend** wird ein 401 nicht automatisch neu getauscht: `apiFetch` wirft den
Fehlertext, und `useConvergeAuth` tauscht pro Seitenlade-Vorgang nur einmal erfolgreich
(Duplikate von `CONVERGE_AUTH` werden ignoriert). Eine neue Sitzung entsteht beim
nächsten Laden des iframes — der Kernel schickt dann `CONVERGE_AUTH` erneut. Nach
einem App-Update mit SDK 1.17 sehen offene Kacheln deshalb einmalig 401, bis sie
neu geladen werden.

**Lokale Entwicklung ohne Kernel:** `/dev/token` erzeugt ein Token mit `jti`, der
Exchange klappt also. Jeder `requireAuth`-geschützte Request braucht aber den
Kernel-Endpoint und antwortet ohne laufenden Stack mit 503 — für geschützte Routen
den vollständigen Stack lokal starten (`CONVERGE_GATEWAY_URL` + `SERVICE_AUTH_KEY`).

### Gelöschte Benutzer: `onUserDeleted` (Pflicht, ab `@efa-one/sdk` 1.31)

Löscht ein Admin im Kernel einen Benutzer, muss jede App dessen Daten entfernen
(DSGVO Art. 17, Löschkonzept 8.3). Der Kernel führt dafür eine Tombstone-Liste
(nur UUID und Zeitpunkt, 90 Tage). `onUserDeleted` holt sie beim Start ab seq 0
und danach alle 10 min, und ruft den Handler mit den Converge-User-UUIDs auf.
Eine App, die bei der Löschung nicht lief oder aus einer Sicherung kommt, holt
die Löschung so beim nächsten Start nach.

Das Scaffold verdrahtet das bereits (ab Template 1.16): `startServer()` ruft nach
`initDb()` `onUserDeleted(deleteUserData)` auf, der Handler steht in
`backend/src/userDeletions.ts` und löscht `app_users` der übergebenen IDs. **Beim Ausbau
der App dort ergänzen**, als eigene `DELETE`-Anweisungen **vor** `app_users`: persönliche
Daten ohne FK auf `app_users` (Entwürfe, Verläufe, Ansichten), die noch über `app_users`
gefunden werden müssen.

```ts
// backend/src/userDeletions.ts (Auszug). IN ($1, $2, …) statt = ANY($1):
// läuft so in PostgreSQL und SQLite gleich.
const placeholders = convergeIds.map((_, i) => `$${i + 1}`).join(', ');
await pool.query(`DELETE FROM app_users WHERE converge_id IN (${placeholders})`, convergeIds);
```

Regeln für den Handler:
- **Idempotent.** Nach jedem Neustart kommen alle Tombstones der letzten 90 Tage
  erneut, auch für Personen, die die App nie kannte.
- **Was gehört wem?** Persönliche Daten (Entwürfe, private Einträge, Ansichten,
  Verläufe) löschen. Firmendaten, die die Person nur angelegt hat (Datensätze,
  veröffentlichte Inhalte), bleiben: `owner_id` wird per `ON DELETE SET NULL` leer.
  Tabellen mit `owner_id … ON DELETE CASCADE` räumt das Löschen von `app_users` mit ab.
- **Wirft der Handler, kommt dieselbe Seite beim nächsten Lauf erneut.** Eine
  Transaktion ist deshalb nicht nötig: Bricht er nach der Hälfte ab, löscht der
  nächste Lauf den Rest, weil jedes `DELETE` idempotent ist. Kein
  `pool.query('BEGIN')`: bei PostgreSQL landet es auf einer beliebigen Verbindung des
  Pools, der SQLite-Adapter kennt keine Transaktion. Wichtig ist nur die Reihenfolge
  (`app_users` zuletzt).
- **Gesetzliche Aufbewahrung** (unveränderbare Protokolle) nicht löschen, sondern
  in der README begründen.
- Kernel ohne Endpoint (vor v1.4.0) → 404, die Hilfe versucht es leise später erneut.
  Gelöscht wird dann aber nichts; deshalb trägt das Scaffold `LABEL one.efa.min-kernel="v1.4.0"`.
- War die App länger als 90 Tage gestoppt, fehlen ältere Löschungen. Dann das
  Lösch-Journal nachziehen (Löschkonzept 8.3/8.4).

### Exchange, Cookie und Service-Aufrufe ab `@efa-one/sdk` 1.23

**Exchange-Vorfilter (efa #282).** `POST /api/auth/exchange` tauscht nur noch Login-
und Gateway-Tausch-Tokens (`gw: 'app'`). Abgewiesen werden Tokens mit `purpose`
(Delegation, RAG, Run-as) oder `serviceKey` (401 `delegation_token_not_accepted`),
mit `gw` ungleich `'app'` (401), mit `forcePasswordChange: true`
(403 `FORCE_PASSWORD_CHANGE`) und mit `tenant` ungleich `'default'`
(403 `tenant_not_supported`). Das Gateway-Tausch-Token (`gw: 'app'`) gilt nur mit dem
Provenance-Token, das der Gateway dem Tausch-Aufruf an genau diese App beilegt
(`sub=converge_kernel`, `aud=SERVICE_KEY`); sonst 401 `gateway_provenance_required` — eine
App, die so ein Token für sich bekommen hat, kann es nicht bei einer anderen eintauschen.
Ein eigener Vorfilter vor dem Exchange ist nicht mehr nötig. Die Claim-Prüfung steht als
`classifyPlatformToken()` auch einzeln bereit.

**Cookie-Pfad (efa #286).** `app_session` liegt im gebauten Image (`NODE_ENV=production`)
auf `/apps/<SERVICE_KEY>/` statt auf `/`; der Browser schickt es damit nur noch an diese
App. Bei `npm run dev` bleibt es auf `/` (lokal ohne Gateway), `APP_SESSION_COOKIE_PATH`
überschreibt beides — `APP_SESSION_COOKIE_PATH=/`, wer das gebaute Image lokal über den
Frontend-Port aufruft. Ein altes Cookie auf `/` löscht der Exchange, sobald der Browser es
mitschickt (nur bei eigenem `APP_SESSION_COOKIE_NAME`; das generische `app_session` kann
einer anderen App gehören); bis dahin gewinnt das neue (längerer Pfad, kommt zuerst). Für das Frontend ändert sich nichts, solange alle
API-Aufrufe über den Gateway-Präfix laufen (`setApiBase('/apps/<key>')` in `useConvergeAuth`).

**Service-Aufrufe: `allowedCallers` ist Pflicht (efa #287, #402, `@efa-one/sdk` 2.0).**
Jeder Guard, der Service-Aufrufe zulässt (`requireRegistryKey`, `requireInternalOrAuth`,
`requireInternalOrAdminOrPermission`), nennt die Service-Keys, die ihn aufrufen dürfen. Der
Aufrufer steht danach in `req.callerService`. Nur Apps eintragen, die die Route fachlich
brauchen:

```ts
import { ANY_SERVICE, KERNEL_CALLER, requireRegistryKey, requireInternalOrAuth, requireInternalOrAdminOrPermission } from '../middleware/auth';

router.use(requireRegistryKey({ allowedCallers: ['converge_chat', KERNEL_CALLER] }));
router.get('/', requireInternalOrAdminOrPermission({ allowedCallers: ['converge_chat'] }, 'myapp.read'), handler);
router.get('/public-info', requireInternalOrAuth({ allowedCallers: ANY_SERVICE }), handler); // selten
```

- Ein Service außerhalb der Liste bekommt bei `requireRegistryKey` 403; bei den
  `requireInternalOr*`-Guards fällt er auf den Benutzer-Weg zurück (Sitzung + Permission).
- `ANY_SERVICE` lässt jeden über den Gateway authentifizierten Service zu. Nur für Routen,
  die wirklich allen Apps offenstehen; im Zweifel die Liste.
- Aufrufer: `converge_kernel` (`KERNEL_CALLER`) bei MCP-Werkzeugen des Kernel-Agenten und
  Abfragen des Kernels, `converge_chat` bei Werkzeugen, die der Agent in efa chat ausführt,
  sonst der Service-Key der aufrufenden App. `converge_access`/`converge_registry`/
  `converge_audit` sind Kernel-Ziele, nie Aufrufer.
- Ohne `allowedCallers` wirft der Guard beim Aufbau der Route (App startet nicht). Direkt als
  Middleware eingehängt (`router.use(requireRegistryKey)`, auch mit `as any`) antwortet er
  auf jeden Request 500 `allowed_callers_required` — Express' Typen fangen diese Form nicht.
- Das Provenance-Token ist höchstens 60 s alt, muss eine `jti` tragen (Kernel ≥ v1.1.0) und
  gilt je App genau einmal; mehrere Guards im selben Request sehen es trotzdem.

**`APP_SESSION_SECRET` (efa #290)** braucht mindestens 32 Byte. Fehlt es oder ist es ein
Platzhalter, startet die App in Produktion nicht (`createExchangeRouter` wirft; außerhalb
von Produktion nur ein Log, damit Tests den Router beim Import bauen können). Ein kürzerer
Wert erzeugt eine Warnung, mit `APP_SESSION_SECRET_STRICT=true` (Template-Vorgabe) einen
Startabbruch.

**`serviceClient`** wiederholt 4xx nicht mehr (`ServiceClientError` mit `status`) und kennt
`call(…, body, { timeoutMs })`. Permission-Lookups brechen nach 5 s ab (fail-closed, 503).

**Rollout-Reihenfolge:** Kernel ab efa_kernel#106/#107 zuerst, dann der App-Bump. Ein
Kernel vor v1.0.0-rc.1 (ohne efa #264) reichte beim Gateway-Tausch noch das
Delegations-Token weiter; das lehnt schon SDK ≥ 1.17 ab (keine `jti`).

## Fachliche Intake-Fragen (Pflicht — verbindlich für Claude)

Diese App hat eine `docs/intake.md`. Sie enthält pro Kernel-/System-Service einen
Block mit der **fachlichen** Frage und der daraus abgeleiteten Code-Stelle.

**Ziel:** Auch Nicht-Entwickler sollen fachlich beschreiben, was die App tun
soll — der Rest (welche SDK-Funktion, welche Permission, welcher
Reporting-Hook) wird daraus abgeleitet. Fragen sind immer fachlich gestellt
(„Wer darf was?"), nicht technisch (nicht „Soll `registerPermissions` aufgerufen
werden?").

### Pflicht-Workflow vor jeder Code-Änderung

1. **Lies `docs/intake.md`.** Pro Frage: Antwort vorhanden → respektieren und
   überspringen. Antwort fehlt (`Status: ⏳ offen`) → vor dem ersten Code-Diff
   stellen.
2. **Vorschlag mitliefern** (Ausnahme: Frage 0, siehe dort). Bevor du eine Frage stellst, leite aus der
   App-Beschreibung (`description` in `package.json` / OpenAPI) eine Vermutung
   ab und formuliere sie so:
   > „Aus der App-Beschreibung **„{description}"** vermute ich
   > **{Heuristik}**. Daher schlage ich vor: **{Default-Option}**. Passt das?"
3. **Frage über `AskUserQuestion`** mit 3–4 vorgeschlagenen Optionen plus
   Freitext-Slot. Die erste Option ist deine Empfehlung mit „(Empfehlung)".
4. **Antwort persistieren** — den entsprechenden Block in `docs/intake.md`
   füllen (Status auf `✅ beantwortet (YYYY-MM-DD)`, Antwort-Text + Ableitung).
5. **Code-Stub setzen** (oder als TODO markieren mit Rückreferenz
   `// INTAKE: docs/intake.md §N`). Status auf `🔧 im Code umgesetzt`.

### Wiedereinstieg / spätere Erweiterungen

- `Template-Version` in `docs/intake.md` < aktuelle Template-Version → nur die
  neu hinzugekommenen Fragen stellen.
- Wenn der User „durchlauf den Intake nochmal" sagt → alle 14 Punkte (0–13) und den
  Block „KI-Zugang" mit den vorhandenen Antworten zur Aktualisierung anbieten.
- Bestands-Apps ohne Frage 0 in `docs/intake.md`: Frage 0 **vor** der nächsten
  Funktionsänderung stellen, auch wenn die App schon läuft.

### Frage 0 — Werkzeug oder Verwaltung? (immer zuerst, nur der User entscheidet)

**Warum es diese Frage gibt:** Wer kein Entwickler ist, beschreibt, was die App *tun*
soll („mach aus dieser Liste jene", „leg eine Aufgabe im ERP an"), aber fast nie, was
sie sich *merken* soll. Baust du nur das Beschriebene, entsteht ein Formular, das nach
dem Schließen alles vergisst. Für manche Apps ist genau das richtig, für andere ist es
ein Fehler, der erst im Betrieb auffällt — dann fehlt die Übersicht, was die App schon
getan hat, und das Nachrüsten ist ein halber Umbau.

**Regeln:**
- Frage 0 kommt **vor allen anderen Fragen und vor dem ersten Code**, auch wenn die
  Beschreibung eindeutig wirkt.
- **Nie selbst beantworten.** Du darfst eine Empfehlung geben und begründen, aber der
  User muss die Antwort ausdrücklich wählen. Ohne ausdrückliche Antwort bleibt der Status
  `⏳ offen`, und du schreibst keinen Code.
- **Alltagssprache.** Gegenüber dem User keine Fachbegriffe: nicht „CRUD", „Persistenz",
  „Datenbank-Schema", „Entität", „Master-Detail", „noun-first". Sag „Übersicht",
  „Eintrag", „bleibt gespeichert", „merkt sich".

**Die drei Grundformen** (so dem User erklären, jeweils mit einem Beispiel aus seinem
eigenen Umfeld, wenn du eins kennst):

| Form | So erklärst du sie | Beispiel |
|---|---|---|
| **(a) Werkzeug** | Du gibst etwas hinein und bekommst sofort ein Ergebnis. Danach ist nichts mehr da, wie bei einem Taschenrechner. | Eine Excel-Liste hochladen und die umgerechnete Liste herunterladen. |
| **(b) Verwaltung** | Die App merkt sich Dinge. Du siehst eine Übersicht aller Einträge, klickst einen an, siehst die Einzelheiten und kannst ihn ändern oder löschen, wie eine Kartei. | Aufgaben, Kunden, Geräte, Anfragen. |
| **(c) Werkzeug mit Verlauf** | Die App erledigt etwas sofort, schreibt aber mit, was sie getan hat. Du siehst später eine Übersicht aller bisherigen Vorgänge: wann, von wem, mit welchem Ergebnis. | Aufträge, die an ein anderes System übergeben werden. |

**Warnzeichen — wann ein reines Werkzeug (a) nicht reicht.** Prüfe die Beschreibung
darauf. Trifft eines zu, sag es dem User konkret, an seinem eigenen Beispiel, und
erkläre die Folge im Alltag:

1. **Das Ergebnis landet in einem anderen System** (ERP, E-Mail, Kalender, Ablage).
   → „Woher weißt du nächste Woche, welche Aufgaben die App angelegt hat und ob das
   geklappt hat? Wie verhinderst du, dass dieselbe Aufgabe zweimal angelegt wird?"
2. **Etwas hat einen Zustand oder eine Frist** (offen, erledigt, fällig am …).
3. **Mehrere Personen arbeiten damit**, oder jemand anderes macht später weiter.
4. **Man will später nachsehen, suchen, korrigieren oder löschen.**
5. **Ein Fehler darf nicht unbemerkt verloren gehen** (z. B. eine Übergabe, die
   fehlgeschlagen ist).

Trifft **keines** zu (reine Umrechnung, Berechnung, einmalige Aufbereitung), ist das
Werkzeug richtig — sag das auch so und dräng keine Übersicht auf.

**Formulierungsvorlage:**

> „Bevor ich anfange, eine Grundsatzfrage, die bestimmt, wie die App aufgebaut wird:
> Soll sich die App etwas merken? Es gibt drei Möglichkeiten: {a/b/c in Alltagssprache}.
> Bei deiner Beschreibung „{Beschreibung}" fällt mir auf: {Warnzeichen, konkret}. Ohne
> Übersicht würde das bedeuten: {Folge im Alltag}. Deshalb würde ich {Empfehlung}
> bauen. Später umzustellen geht, ist aber deutlich mehr Arbeit als jetzt. Wie soll es
> sein?"

Frag per `AskUserQuestion` mit den drei Formen als Optionen (deine Empfehlung zuerst,
mit Begründung in der Beschreibung).

**Bei (b) oder (c) direkt nachfragen:** „Welche Dinge soll die App sich merken, und was
gehört zu jedem davon?" — z. B. „Aufgabe: Titel, zuständige Person, Fälligkeit, ob sie im
ERP angekommen ist". Hängen Dinge zusammen (Positionen gehören zu einem Auftrag), frag
das mit. Antworten in `docs/intake.md §0` eintragen.

**Was du daraus ableitest:**

| Antwort | Umsetzung |
|---|---|
| (a) Werkzeug | Eine Seite mit Eingabe und Ergebnis. Keine Tabelle in der Datenbank für Fachdaten, keine `DataTable`. Frage 2 und Frage 4 meist `↪ entfällt (Werkzeug)`. |
| (b) Verwaltung | Je genanntem Ding: Tabelle in `schema.sql` (mit `tenant`, ggf. `owner_id`), Routen zum Auflisten, Lesen, Anlegen, Ändern, Löschen, Übersicht als `DataTable` (siehe „Listen-Verhalten") und Einzelansicht als **Detailseite unter sprechender URL** `/<kürzel>/<nummer>/` (siehe „Sprechende URLs und Detailseiten"); `RecordDialog` nur für kleine Einträge ohne eigene Adresse. `reportEvent` nach jedem Schreibvorgang. |
| (c) Werkzeug mit Verlauf | Die Werkzeug-Seite plus eine Vorgangs-Tabelle (Zeitpunkt, ausgelöst von, kurze Beschreibung der Eingabe, Ergebnis/Status, Fehlertext). Übersicht der Vorgänge als `DataTable`, Einzelansicht nur lesend. Fehlgeschlagene Vorgänge sichtbar markieren. |



### Pflichtfragen (9) — nach Frage 0

Reihenfolge ist verbindlich. Wenn `/new-app` schon einen Pre-Intake gemacht hat
(Fragen 0, 1, 2, 7, 8, 9 und KI-Zugang — alles, was direkt aufs Scaffolding wirkt),
starte beim ersten unbeantworteten Punkt.

| # | Frage (in Du-Form, Deutsch) | Vorgeschlagene Optionen | Was du daraus ableitest |
|---|---|---|---|
| 1 | Wer darf in deiner App was? Beschreibe die Rollen aus Sicht der Mitarbeiter. | (a) Alle dürfen alles — nur `.default` reicht  (b) Lesen / Bearbeiten / Admin (Empfehlung)  (c) Eigene Rollen | `registerPermissions(SERVICE_KEY, [...])` in `backend/src/index.ts`; `requireAdminOrPermission(...)` auf POST/PATCH/DELETE; `x-converge.default_permissions` synchron in `routes/openapi.ts` |
| 2 | Sehen alle Benutzer dieselben Daten, oder soll jeder Mitarbeiter nur seine eigenen Datensätze sehen? | (a) Alle sehen alle Daten (zentrale Verwaltung)  (b) Jeder sieht nur eigene Daten  (c) Eigene + explizit geteilte Daten  (d) Rollenabhängig (Mitarbeiter eigene, Vorgesetzte alles) | bei (a): keine Änderung. bei (b)/(d): `WHERE owner_id = $userId` in jeder SELECT-Route, zentral als `restrictToOwner(req, query)`-Helper in `backend/src/db/scope.ts`. bei (c): zusätzliche `record_shares`-Tabelle in `schema.sql`. bei (d): `canSeeAll`-Permission-Check vor dem Filter |
| 3 | Welche Vorgänge in deiner App sollen im efa-one-Dashboard als Kennzahlen sichtbar werden? | (a) Anzahl neuer Einträge  (b) Abgeschlossene Vorgänge  (c) Fehler / Abbrüche  (d) Eigene | `reportEvent` / `reportActivity` / `reportMetric`-Hooks in den passenden Routen (siehe „Audit & Reporting accompany every business logic change" weiter unten) |
| 4 | Welche Vorgänge müssen revisionssicher protokolliert werden? | (a) Nur Löschungen  (b) Genehmigungen + Statusänderungen + Löschen (Empfehlung bei Compliance)  (c) Alle Schreibvorgänge  (d) Keine | `logAudit('entity.verb', { targetId, …context })` in den entsprechenden Routen |
| 5 | Wann sollen Nutzer eine Push-Benachrichtigung in efa-one erhalten? | (a) Bei Zuweisung  (b) Bei Fehler / Frist  (c) Nie  (d) Eigene | `sendNotification({ userId, type, title, body, link })` mit deep-link auf die App |
| 6 | Versendet die App E-Mails nach außen? | (a) Nein  (b) Transaktional (Bestätigung, Reset)  (c) Regelmäßige Reports — Cron geplant | `sendMail({ to, subject, body_text })` aus `@efa-one/sdk/backend/mail`. Bei (c): Versand über „Tägliche Aufgaben“ (eigene Fälligkeitsprüfung, kein Paket) |
| 7 | Soll der efa-one-KI-Assistent Aktionen in deiner App ausführen können (z.B. „Lege einen neuen Kunden an" per Sprachbefehl)? | (a) Nein, App ist nur über UI bedienbar  (b) Nur Lesen (Listen abfragen)  (c) Lesen + Schreiben | `registerApiMetadata(SERVICE_KEY, { capabilities: [...] })` mit `ApiCapability`-Einträgen pro Aktion; URL-Parameter `:id` müssen im `requestSchema` als Property vorkommen |
| 8 | Greift deine App auf Daten anderer efa-apps zu (Kalender, Mail, Chat, ZBV, …)? | (a) Nein  (b) Mehrfach-Auswahl aus installierten Apps  (c) Eigene Liste | Service-Keys in `docs/intake.md §8`; `resolveService(...)` + `serviceClient.call(...)` in `backend/src/services/`-Stubs; **niemals** hardcoded Hosts |
| 9 | In welchen Sprachen soll die App verfügbar sein? | (a) Nur Deutsch (Empfehlung für interne Apps)  (b) Deutsch + Englisch  (c) Mehr | bei (a): Texte direkt im Code, `frontend/src/lib/i18n.tsx` samt Test und Eintrag in `frontend/vitest.config.ts` löschen, ebenso `APPINFO.en.md`. Bei (b)/(c): `frontend/src/locales/{de,…}.json` + `frontend/src/lib/i18n.tsx` (siehe „Mehrere Sprachen“, kein `i18next`; feste Texte der SDK-Tabellen und -Dialoge bleiben deutsch, vorab sagen); im Backend `loadLocales()` falls Texte zurückgegeben werden |

### KI-Zugang über einen API-Key (nach den Pflichtfragen)

Stell die Frage, wenn die Beschreibung auf KI hindeutet („KI", „automatisch erkennen",
„zusammenfassen", „übersetzen", „auswerten", „Text erzeugen", „Bild", „Texterkennung",
„Spracherkennung", „Websuche", „Chat") oder wenn eine der bedingten Fragen 10 oder 12
mit Ja beantwortet wird. Trifft nichts davon zu, setzt du den Block auf `↪ übersprungen`.

| Frage | Optionen | Was du daraus ableitest |
|---|---|---|
| Nutzt deine App KI (Texte erzeugen oder auswerten, zusammenfassen, übersetzen, Bilder, Texterkennung, Spracherkennung, Websuche)? | (a) Nein  (b) Ja, über einen API-Key aus dem efa one Portal | bei (b): Einstellung `EFA_AI_KEY`, KI-Client gegen `https://ai.efaone.de/v1`, Modellauswahl aus `GET /v1/models` (Regeln unten) |

Bei (b) sagst du dem User, dass die App einen **API-Key aus dem efa one Portal** braucht:
„Im Portal unter **KI** → **API-Keys** → **API-Key erstellen**: Bezeichnung, Abo, Typ
der KI, Modelle und Monatslimit wählen, den Key einmal kopieren. Eingetragen wird er in der
App hinter dem Zahnrad bei ‚API-Key aus dem efa one Portal', nie im Chat." Der Typ am Key
muss zur Funktion passen (Text, Embedding, Texterkennung, Spracherkennung, Bild, Websuche).
Die Antwortoptionen sind nur (a) und (b). Biete keinen anderen KI-Weg an.

**Regeln für den KI-Zugang:**

- **Einstellung `EFA_AI_KEY`** (geheim, Pflicht, Bezeichnung „API-Key aus dem efa one
  Portal") auf der Einstellungsseite hinter dem Zahnrad, verschlüsselt in der App-DB
  (Node `crypto`, keine neue Dependency). Eingabe mit `SecretInput` (siehe „API-Keys /
  Passwörter"). Nie in die `.env`, nie im Chat erfragen, nie an das Frontend zurückgeben.
- **Basis-URL** fest `https://ai.efaone.de/v1` im Code (das efa Gateway). Nur für lokale
  Tests über die technische Env `EFA_AI_BASE_URL` überschreibbar. Header
  `Authorization: Bearer <key>`.
- **Modelle:** Die Einstellungsseite bietet die Auswahl aus `GET /v1/models` an (mit dem
  Key aufgerufen; liefert nur, was der Key darf, mit `modality` und `capabilities`).
  Gespeichert wird der `id`-Wert. **Kein Code fragt Modell-IDs ab**, auch nicht per Regex:
  Was ein Modell kann, steht in `capabilities`. Fehlt ein Feld, gilt die vorsichtige Vorgabe.
- **Aufrufe** OpenAI-kompatibel: `/v1/chat/completions`, `/v1/responses`, `/v1/embeddings`,
  `/v1/audio/transcriptions`, `/v1/images/generations`, dazu `/v1/ocr` und
  `/v1/web-search`. Antworten von Denkmodellen können `content` als Liste von Teilen
  liefern; dann nur die `text`-Teile lesen.
- **Fehler** verständlich anzeigen und aufs Portal verweisen: 401 → „API-Key ungültig oder
  gesperrt", 402 `key_limit_reached` → „Monatslimit des API-Keys erreicht", 402
  `overage_cap_reached` → „Obergrenze der Zusatznutzung erreicht", 402
  `license_expired` → „Abo nicht aktiv", 403 → „Modell oder Typ für diesen API-Key nicht
  freigegeben". Fehlt der Key, zeigt die App einen Hinweis mit Verweis auf die
  Einstellungen statt eines Fehlers.
- **Netz:** Der App-Container braucht Ausgang zu `ai.efaone.de:443`.
- **Verbrauch** zählt als Zusatznutzung der Organisation und erscheint im Portal je Key,
  nicht im KI-Kontingent der Person. Die App schickt keine Benutzerkennung an das Gateway.
- **Ausnahme Wissens-Silos (Frage 11):** RAG läuft über efa-ai der Instanz
  (`converge_ai`), dafür gibt es keinen API-Key-Weg.

### Bedingte Fragen (4) — nur bei Heuristik-Treffer stellen

Stell die Frage automatisch, wenn die App-Beschreibung eines der Trigger-Wörter
enthält. Sonst „↪ übersprungen" lassen und beim Implementieren der jeweiligen
Funktion noch einmal nachfragen.

| # | Frage | Trigger-Wörter in der Beschreibung | Ableitung |
|---|---|---|---|
| 10 | Sollen Belege oder Dokumente per OCR ausgelesen werden? | „Beleg", „Rechnung", „Scan", „PDF", „Dokument" | setzt KI-Zugang (b) voraus, Typ „Texterkennung" am Key; `POST /v1/ocr` am efa Gateway mit `EFA_AI_KEY`, Modell aus `GET /v1/models`; Upload-Route-Stub |
| 11 | Soll die App eigenes Wissen für KI-Antworten bereitstellen (RAG / Wissens-Silo)? | „Anleitung", „FAQ", „Wissen", „Suche" | `converge_ai` Silo-Anlage beim Start; Embedding-/Such-Aufrufe |
| 12 | Soll der Nutzer per Sprache eingeben können (Voice2Text)? | „Sprache", „Aufnahme", „mobil", „unterwegs" | setzt KI-Zugang (b) voraus, Typ „Spracherkennung" am Key; `POST /v1/audio/transcriptions` am efa Gateway mit `EFA_AI_KEY` (Audio als `multipart/form-data`), Modell aus `GET /v1/models`; Mikrofon-Button im Frontend |
| 13 | Soll die App planmäßig im Hintergrund laufen (z.B. nächtlicher Reminder, wöchentlicher Report)? | „täglich", „wöchentlich", „Erinnerung", „Report" | `runDaily` nach dem Muster in „Tägliche Aufgaben“, kein `node-cron`; Uhrzeit und Schalter als Einstellung der App, wenn ein Admin sie ändern soll |

### Was NICHT abgefragt wird (immer automatisch im Template)

- Auth (JWT-Validierung, Cookie-Exchange, `requireAuth`/`requireAdmin`)
- Health-Endpoints (`/health`, `/api/health`)
- OpenAPI-Endpoint `/api/openapi.json` (Discovery-Vertrag)
- Service-Registry-Eintrag (automatisch über Tile-Anlage)
- IPC-Grundgerüst (`CONVERGE_GO_BACK`, `CONVERGE_DECLARE_APP_INFO`)
- Pflicht-`reportEvent` nach jeder DB-Schreiboperation — laut Doku verbindlich;
  Frage 3 verfeinert nur, **was** geloggt wird, nicht **ob**
- Standard-Permission `.default` (automatisch via Tile — die einzige, die der Kernel selbst anlegt;
  alles Weitere kommt aus Frage 1 über `registerPermissions()`)
- Build-Pflicht, Network-Setup, Cookie-Namen — fest verdrahtet
- **Stack-Variante (Standard 3-Container/PostgreSQL vs. Single-Container/SQLite):** wird im
  `/new-app`-Pre-Intake einmalig festgelegt (siehe Abschnitt „Stack-Varianten" oben) und
  bestimmt Compose-/Dockerfile-/Schema-Auswahl. Danach nicht mehr Teil des fachlichen Katalogs.

### Definition of Done für den Intake

Eine App ist „fachlich vollständig" wenn:

- Frage 0 vom User **ausdrücklich** beantwortet ist (nicht von dir abgeleitet)
- bei Frage 0 = (b): für jedes genannte Ding Übersicht (`DataTable`), Einzelansicht
  (Detailseite unter `/<kürzel>/<nummer>/`, bei kleinen Einträgen `RecordDialog`) und
  Speichern in der App-Datenbank existieren
- jede Seite hat einen sprechenden Pfad; Browser-Zurück und Aktualisieren landen auf derselben Ansicht
  samt Reiter und Filter (`HashRouter` + `notifyRouteChange` + `useUrlState`)
- bei Frage 0 = (c): Vorgangs-Tabelle + Verlaufsübersicht existieren
- alle 9 Pflichtfragen in `docs/intake.md` Status ≥ `✅ beantwortet` haben (oder bei
  Frage 0 = (a) begründet `↪ entfällt`)
- Block „KI-Zugang" und bedingte Fragen 10–13 entweder beantwortet oder als „↪ übersprungen" markiert sind
- `registerPermissions(...)` in `backend/src/index.ts` Frage 1 reflektiert
- `x-converge.default_permissions` in `routes/openapi.ts` synchron zu Frage 1 ist
- bei Frage 2 ≠ (a): `restrictToOwner`-Helper bzw. äquivalenter `owner_id`-Filter
  in jeder SELECT-Route der App existiert
- bei Frage 4 = (b)/(c): `logAudit`-Hooks vorhanden
- bei Frage 5 ≠ (c): `sendNotification`-Hooks in passenden Routen
- bei Frage 6 ≠ (a): `sendMail`-Aufruf vorhanden
- bei Frage 7 ≠ (a): `registerApiMetadata` mit ≥ 1 Capability + Schema in OpenAPI
- bei Frage 8 ≠ (a): `serviceDiscovery`-Lookups vorhanden
- Frage 9: `locales/{de,…}.json` angelegt (nur bei mehr als einer Sprache)
- bei KI-Zugang = (b): Einstellung `EFA_AI_KEY` auf der Einstellungsseite (verschlüsselt, `SecretInput`),
  Modellauswahl aus `GET /v1/models`, Fehlertexte für 401/402/403; kein Key in `.env.example`
- bei bedingten 10 und 12 = ja: Aufrufe über den KI-Zugang (`/v1/ocr`, `/v1/audio/transcriptions`) + Stub-Routen
- bei bedingter 11 = ja: Silo-Anlage über `converge_ai` + Stub-Routen

> **User-Eingabevorlage:** Wenn der User selbst die fachliche Beschreibung
> strukturiert liefern will, verweise ihn auf `docs/BUSINESS_PROMPT_TEMPLATE.md`.
> Dort steht die Copy/Paste-Vorlage. `intake.md` ist die Antwort-Persistenz auf
> deiner Seite — `BUSINESS_PROMPT_TEMPLATE.md` ist die Eingabe-Vorlage auf
> User-Seite.

## Where to add business logic

| What | Where |
|---|---|
| New API routes | `backend/src/routes/` |
| New DB tables | `backend/src/db/schema.sql` (below the divider) |
| New pages | `frontend/src/pages/` |
| Shared types | `backend/src/types.ts` / `frontend/src/types.ts` |

### Audit & Reporting accompany every business logic change

Every route that creates, updates, or deletes data must emit reporting/audit calls after the DB write succeeds.
These calls are **mandatory** – they feed the efa-one dashboard reporting-db and compliance audit trail.
Never await them on the critical path. Never skip them.

| Action type | Required call | Timing |
|---|---|---|
| Create / update / delete any entity | `reportEvent('entity.verb', { id, ...context }, req.user?.convergeId)` | After successful DB write |
| User-facing action (export, submit, approve, reject) | `reportActivity('verb', 'entity', req.user?.convergeId)` | After action completes |
| Measured operation (batch, file processing, sync) | `reportMetric('name_ms', elapsed, { ...dims })` | After operation |
| Permission-relevant / compliance event | `logAudit('entity.verb', { targetId, userId: req.user?.convergeId, ...context })` | After action |
| Errors with business context | `reportLog('error', 'message', { ...context })` | In catch block |

**Event naming:** `noun.verb` lowercase — e.g. `order.created`, `export.started`, `approval.rejected`.

`reportActivity`'s `userId` is **mandatory in practice** — the kernel silently drops the
entry if it's missing or doesn't resolve to a real Converge user (`user_activity.user_id`
is `NOT NULL`). `reportEvent`'s `userId` is optional; omit it only for system-triggered
events with no acting user. Always pass the platform user id (`req.user?.convergeId`),
**never** `req.user?.sub` (that's the app-local id and won't resolve against the kernel's
`users` table) and never a raw session cookie/token.

```ts
import { reportEvent, reportActivity, reportMetric, reportLog } from '@efa-one/sdk/backend/reporting';
import { logAudit } from '@efa-one/sdk/backend/audit';

// After a successful DB insert:
reportEvent('item.created', { itemId: result.id }, req.user?.convergeId);

// After a user-triggered export:
reportActivity('export', 'items', req.user?.convergeId);

// After a permission-relevant action (role change, access grant). No token argument:
// audit authenticates with the service key, the acting user goes into the payload.
logAudit('user.role_changed', { targetId: userId, newRole: 'admin', userId: req.user?.convergeId });
```

Both clients are fire-and-forget. If `REPORTING_URL` / `AUDIT_URL` is not set, calls are silent no-ops — no try/catch needed around them.

## UI components

Das efa-one-Design-System-Kit kommt aus dem SDK: **`@efa-one/sdk/frontend/ui`**
(nicht mehr als vendored Kopie im App-Repo). So propagieren Fixes/Features am Kit
per SDK-Version-Bump in alle Apps.

```tsx
import { Button, FormField, Input, Select, Switch, Badge, Dialog, DropdownMenu, Tooltip, EmptyState, Skeleton, RecordDialog, Alert, DataTable } from '@efa-one/sdk/frontend/ui';
```

**Einmal pro App** die Begleit-Styles importieren (liefert die `.badge`/`.alert`/`.skeleton`-
Klassen, Shimmer-Keyframes und die AA-Text-Tokens `--color-<ton>-text`, siehe Regeln
unten) — im Template steht das bereits in `main.tsx`:

```tsx
import '@efa-one/sdk/frontend/ui/styles.css';
```

Voraussetzung im Consumer (liefert das Scaffold mit): die Design-Tokens
(`--color-*`, `--border-radius-*`, aus `converge-tokens.css`, kernel-runtime-
überschrieben), das Tailwind-Radius-Mapping (`tailwind.config.js`, per `@config`
aus `src/index.css` geladen) **und der SDK-Pfad als `@source`** in `src/index.css`
(`@source "../node_modules/@efa-one/sdk/frontend/**/*.js";`). Das Scaffold läuft auf
**Tailwind v4** (`@import "tailwindcss"`, PostCSS-Plugin `@tailwindcss/postcss`);
dessen automatische Quellen-Erkennung überspringt `node_modules`. Fehlt der
`@source`-Eintrag, fehlen alle Klassen, die nur in SDK-Komponenten vorkommen
(`fixed`, `z-50` …) — `Dialog`/`RecordDialog` erscheinen dann nicht.
Bestands-Apps auf Tailwind v3 tragen den Pfad stattdessen in `content` der
`tailwind.config.js` ein (`'./node_modules/@efa-one/sdk/frontend/**/*.js'`).

| Component | When to use |
|---|---|
| `Button` | All buttons — variants: `primary`, `secondary`, `danger`, `ghost`. Pass `loading` for spinner. |
| `Switch` | **Jeder boolesche Wert in der UI** (Einstellung an/aus: „Aktiv“, „Widget anzeigen“, „Benachrichtigungen“). `<Switch label="…" description="…" checked={v} onCheckedChange={setV} />`; nur der Schalter ohne Beschriftung: `SwitchControl` mit `aria-label`. Mit `name` liefert er im nativen Formular/`FormData` `"true"`/`"false"`. `tone="danger"`, wenn „an“ eine Einschränkung ist („Konto gesperrt“). **Checkbox nur** für (a) die Auswahl von Zeilen/Einträgen (Tabellen: macht die `DataTable`, sonst `CheckboxGroup`) und (b) aktive Bestätigungen („Ich habe gelesen …“, „Ich stimme zu“) mit `Checkbox`. |
| `Badge` | Status labels — variants: `success`, `warning`, `danger`, `neutral`. |
| `FormField` | **Jedes Formularfeld** (ab SDK 1.32): Beschriftung, Pflicht-Stern (`required`), `hint`, `error`. Die Felder darin übernehmen `id`, `aria-describedby`, `aria-invalid`, `required`, `disabled` selbst. Mehrere Steuerelemente unter einer Beschriftung (`RadioGroup`, `CheckboxGroup`): `as="group"`. Zwischenüberschriften: `FormSection`. Keine eigenen `Field`-Bausteine oder `inputCls`-Konstanten. |
| `Input` / `Textarea` | Freitext ein- bzw. mehrzeilig (`mono` für JSON/Code). Für Datum + Uhrzeit `DateTimeField`. |
| `Select` | Wenige feste Werte (natives `<select>`, `options` + `placeholder`, `onValueChange`). Nie ein `<select>` mit eigenen Klassen. |
| `Combobox` | Lange Listen mit Suche (Personen, Partner, Modelle); lokale Suche oder `onSearchChange` für Serversuche. |
| `SegmentedControl` / `RadioGroup` | 2–5 sichtbare Optionen: Umschalter, der sofort wirkt (Ansicht, Zeitraum) bzw. Auswahl mit Erläuterung je Option. |
| `Checkbox` / `CheckboxGroup` | Auswahl mehrerer Einträge und aktive Zustimmung. **Nicht** für Ein/Aus-Einstellungen (→ `Switch`). |
| `SearchInput` | Suchfeld über Listen (Lupe, „×“, Escape leert). |
| `SecretInput` | API-Keys, Passwörter, Client-Secrets: gespeichert = feste Punktreihe, sonst leer; kein Hinweis „leer = unverändert“ (ab 1.33). Ab 1.34 mit Auge, das nur die neue Eingabe aufdeckt. Kein eigenes Passwortfeld mit Auge bauen. |
| `FileDropzone` | Datei-Upload per Klick oder Ziehen; prüft `accept`, `maxSize`, `maxFiles`, abgelehnte Dateien über `onReject`. |
| `useToast` | Kurze Rückmeldung nach einer Aktion („Gespeichert“). Braucht einmal `<ToastProvider>` um die App (neben `TooltipProvider`). Fehler, die im Formular behoben werden müssen, bleiben `Alert`. |
| `Spinner` / `Progress` | Laden ohne bekannte Form bzw. Fortschritt und Kontingente (`tone`). |
| `Card` | Umrandeter Abschnitt einer Seite (Einstellungsblock, Kennzahlen); `padding="none"` für Tabellen. |
| `Collapsible` | Auf-/zuklappbarer Abschnitt („Erweitert“). |
| `Breadcrumb` | Pfad auf Detailseiten („Geschäftspartner › 0000010100“). |
| `Pagination` | Listen, die der Server seitenweise liefert (die `DataTable` blättert nicht). |
| `Popover` | Kleines Formular oder Details an einem Auslöser (Filter, Schnelleinstellung). Aktionslisten bleiben `DropdownMenu`. |
| `Avatar` / `CopyButton` / `Separator` / `Kbd` | Personenbild mit Initialen, Kopieren mit Bestätigung, Trennlinie, Tastenkürzel. |
| `Alert` | Fehler-/Status-**Banner** in Formularen/Dialogen — variants: `error`, `success`, `warning`, `info`; ab SDK 1.25 immer mit „×" oben rechts (ohne `onDismiss` blendet es sich selbst aus — nur für feste Hinweise; Meldungen aus App-State immer mit `onDismiss`, sonst bleibt derselbe Fehler nach dem Schließen verborgen; `dismissible={false}` schaltet das „×" ab — **nicht verwenden**: jede Meldung muss sich schließen lassen, auch feste Hinweise und Warnungen aus Läufen). Nie handgerollt (Kontrast-Falle, siehe Regel unten). |
| `Dialog` | Confirmations, forms in modal. Always use for destructive actions. Breite über `size` (`sm`…`6xl`, Default `3xl` = 768 px, seit SDK 1.24) — nicht per `className` überschreiben. Kurze Bestätigungen („Wirklich löschen?“) mit `size="sm"`, sonst stehen zwei Zeilen Text in einem 768 px breiten Kasten. **Höhe** ist auf `90vh` gedeckelt: der Body scrollt, Header und Footer stehen fest — Formulare dürfen also beliebig lang werden, der Speichern-Button bleibt erreichbar. Ein Banner, das beim Scrollen sichtbar bleiben muss (Fehler/Validierung), gehört in den `banner`-Slot, **nicht** in `children`. Ab SDK 2.5: `headerExtra` (fester Bereich unter dem Titel), `height="fill"` (feste Höhe). |
| `RecordDialog` | Lesen/Bearbeiten **kleiner Einträge ohne eigene Adresse** (Einstellungen, Kataloge, Unterpositionen). Geschäftsobjekte bekommen eine Detailseite mit sprechender URL (siehe „Sprechende URLs und Detailseiten"). Breite wie beim `Dialog` über `size` (Default 768 px). |
| `useRecords` | Fertiger Ablauf für CRUD-Listen (laden, anlegen, bearbeiten, löschen) zu `RecordDialog` + `ConfirmDeleteDialog`. Statt eigener `save()`-Funktionen. |
| `ConfirmDeleteDialog` | Bestätigung vor dem Löschen (`size="sm"`, Fehlerbanner). |
| `ConfirmDialog` | Jede andere Rückfrage (Deaktivieren, Trennen, Widerrufen). Ersetzt `window.confirm`; `variant="danger"` (Vorgabe) setzt den Fokus auf „Abbrechen“. |
| `Tabs` + `TabPanel` | Reiter einer **Detailseite** (Objekt mit Unterlisten). `hasError` markiert einen Reiter mit ungültigem Feld (SDK ≥ 2.5). Nicht im Dialog; muss es doch sein, dann als `headerExtra` mit `height="fill"`. |
| `SidePanel` | Detail eines Listeneintrags rechts neben der Liste (nicht modal, Liste bleibt bedienbar), etwa ein Dokumenttext. |
| `DateTimeField` | Datum + Uhrzeit als `TT.MM.JJJJ HH:MM`. Nie `<input type="datetime-local">` (zeigt je nach Browser `mm/dd/yyyy`). |
| `DropdownMenu` | Context menus, "more" menus (MoreHorizontal icon). |
| `Tooltip` | Hints on icon-only buttons. |
| `EmptyState` | Every list/table that can have zero items. |
| `Skeleton` | Initial data loading — not for button submit states (use `Button loading` instead). |
| `DataTable` | **Pflicht** für jede Liste/Tabelle (siehe „Listen-Verhalten" weiter unten). Ab SDK 2.5: `selection.isSelectable` (Zeile ohne Checkbox), `rowStyle` (Zeile tönen). |

**Icons:** import from `frontend/src/lib/icons.ts` for the curated set, or directly from `lucide-react`.
Sizes: `w-4 h-4` inline, `w-5 h-5` standalone. Never use other icon libraries.

**Rules:**
- No fully-styled component libraries (MUI, Ant Design, Chakra, shadcn)
- All colors via `var(--color-*)` — never hardcoded hex values
- **Signalfarbe als Schrift nur über die `-text`-Tokens.** `--color-danger|warning|success|primary`
  sind Flächen-/Rahmen-/Icon-Farben; als Text auf hellem Grund fallen sie durch WCAG AA
  (4,5 : 1 — im Kernel-Theme „Standard Light" Bernstein 2,15, Grün 2,28, Orange 2,95, Rot 3,76).
  Für Text, Links und Status-Zellen deshalb `text-[var(--color-danger-text)]`,
  `…-warning-text`, `…-success-text`, `…-primary-text` — oder die fertigen Klassen
  `signal-text-danger|warning|success|primary`. Die Tokens + Klassen liefert
  `@efa-one/sdk/frontend/ui/styles.css` (ab SDK 1.19.0), abgeleitet per `color-mix()` Richtung
  `--color-text-primary` — sie passen sich also jedem Kernel-Theme an, hell wie dunkel, und
  werden **nicht** in der App-`index.css` nachdefiniert. `Badge`, `Alert` und
  `DropdownMenu` (`variant="danger"`) nutzen sie bereits.
- Destructive actions always behind a `Dialog` confirmation
- **Fehler-/Validierungsbanner immer über `Alert` (nie handgerollt).** Zwei
  Pflichtregeln (Details: `app-development-specs/DESIGN_SYSTEM.md` → „Zustände →
  Fehler-/Validierungsbanner"): **(1) lesbarer Kontrast** — nie Text in der
  Flächen-Farbe; **niemals** `bg-[var(--color-danger)] bg-opacity-10` (die
  Opacity wirkt auf Arbitrary-Farben nicht → Rot-auf-Rot). **(2) sichtbar am Ort
  der Aktion** — das Banner sitzt oben im Body, **außerhalb** des scrollenden
  Bereichs (`shrink-0`), damit es beim Klick auf einen weiter unten liegenden
  Submit-Button sichtbar ist. Dismissbar („×") + beim erneuten Validieren
  `setError('')`. `noValidate` am `<form>`, damit alle Fehler durch dasselbe
  Banner laufen (nicht die native Browser-Bubble).
- **Runde Ecken (Werte seit 28.12.2026: 8/12/16 px, wie efa chat).** Drei Stufen nach Bedeutung:
  `rounded-sm` 8 px für Bedienelemente (Buttons, Felder, Badges, Tags), `rounded-md` 12 px für Flächen im
  Inhalt (Karten, Tabellen, Hinweise), `rounded-lg` 16 px für alles, was darüber liegt (Dialoge, Menüs,
  Panels). Der Radius kommt ausschließlich aus `--border-radius-sm|md|lg`, die in `tailwind.config.js`
  verdrahtet sind (`rounded` ohne Zusatz = md). `rounded-full` nur für echte Kreise (Spinner, Avatare,
  Status-Punkte), `rounded-none` nur für bewusst eckige Sonderfälle. **Niemals** `rounded-xl|2xl|3xl` oder
  feste `rounded-[Npx]`: sie umgehen die CSS-Variable, die einzige Stellschraube. Liegt eine getönte Fläche
  (Tabellenkopf, Fußzeile, Bild) am Rand einer runden Karte, bekommt die Karte `overflow-hidden`, sonst ragt
  die Fläche über die Ecke. Ganz kleine Kästchen (Checkbox-Größe) auf 4 px deckeln:
  `min(var(--border-radius-sm), 4px)`.

## Sprache & Umlaute (Pflicht für deutschsprachige Apps)

Deutsche Umlaute (**ä, ö, ü, ß** inkl. scharfes ß) müssen in allen user-facing Strings als echte Unicode-Zeichen geschrieben werden — **nicht** als Umschreibungen `ae`, `oe`, `ue`, `ss`.

Das gilt für:
- UI-Labels, Button-Texte, Dialog-Titel, Beschreibungen, Platzhalter
- Fehlermeldungen und Hinweistexte (auch Backend-Responses und `alert()`-Texte)
- Kommentare in deutscher Sprache
- LLM-System-Prompts und User-Prompts
- README-/Doku-Texte

**Beispiele:**
- ✅ „Schließen", „Größe", „Änderung", „Müssen", „Straße"
- ❌ „Schliessen", „Groesse", „Aenderung", „Muessen", „Strasse"

**Ausnahmen** (hier `ae/oe/ue/ss` zulässig):
- Variablennamen, Funktionsnamen, Property-Keys (`aenderungsgrund`, `var_groesse`)
- CSS-Klassen, URL-Pfade, technische Identifier
- Dateinamen im Dateisystem
- Tag-/Slug-Normalisierung (siehe `helpers/normalize.ts`-Pattern)

**Häufige Verstöße bei Claude:** „Schliessen" statt „Schließen", „muessen" in Hinweistexten, „Aenderung" in Toast-Messages. Vor jedem User-facing String ein Kontroll-Blick.

## Dialoge (Pflicht)

1. **Genau ein Schließen-Weg.** Lese-Dialoge: nur das X oben (und Escape). Formulare:
   „Abbrechen“ + Primäraktion; das X ist dasselbe wie „Abbrechen“. Kein zusätzliches
   „Schließen“ in der Fußzeile, wenn es das X gibt.
2. **Höchstens drei Elemente in der Fußzeile.** Weitere Aktionen in ein „…“-
   `DropdownMenu`. Destruktives steht nie neben der Primäraktion, sondern im Menü
   (`variant="danger"`) und fragt über `ConfirmDialog` nach.
3. **Kein `window.confirm`, kein `alert`.** Rückfragen über `ConfirmDialog` bzw.
   `ConfirmDeleteDialog`, Fehler als `Alert` im `banner`.
4. **Kein Dialog über Dialog.** Braucht ein Dialog einen zweiten (Liste, Protokoll,
   Volltext), ist der erste eine Seite: Detailseite mit `Tabs`, Einzelansicht im
   `SidePanel`. Ausnahme: die kurze Rückfrage (`ConfirmDialog`).
5. **Breiten:** Formulare `2xl`, Lese-Ansichten `3xl`, Rückfragen `sm`. Listen und
   Volltexte gehören nie in einen Dialog.
6. **Fokus beim Öffnen** auf das erste Feld, ohne Feld auf den Dialog selbst (Vorgabe
   von `Dialog`), bei Rückfragen auf „Abbrechen“; nie auf das X, nie auf „Löschen“.

## Page-Layout — zentrierte Container (Pflicht)

Alle Form-/Settings-/Detail-Sub-Pages werden **zentriert**. `max-w-*` ohne `mx-auto` ist der häufigste Copy-Paste-Fehler beim Schreiben neuer Pages aus diesem Template.

**Pflicht-Pattern:**

```tsx
<div className="p-6 max-w-3xl mx-auto space-y-4">
  {/* Settings-Sub-Page / Formular / Detail-Inhalt */}
</div>
```

| Page-Typ | Empfohlene Max-Breite | Anmerkung |
|---|---|---|
| Settings-Sub-Page, einfaches Formular | `max-w-3xl` (768 px) | Standard für Konfigurationsmasken |
| Komplexes mehrspaltiges Formular | `max-w-4xl` (896 px) | z. B. Detail-Form mit Side-by-Side-Inputs |
| Listen-/Detail-Hauptseite mit Sidebars | `max-w-[100rem] mx-auto` oder voll | Sidebars stellen die Strukturierung |

`max-w-3xl` alleine erzeugt einen 768 px-Block am linken Bildschirmrand — auf großen Displays sieht das unfertig aus und ist ein Design-Bruch. **`mx-auto` ist nicht optional.**

**Vor dem Commit kurz prüfen:**

```bash
grep -rEn "className=\"[^\"]*max-w-[^\"]*\"" frontend/src/pages \
  | grep -v "mx-auto" \
  | grep -v "ListPage\|DetailPage"   # Hauptseiten mit Sidebars sind Ausnahmen
```

Treffer ohne `mx-auto` sind in 95 % der Fälle Schlampigkeit.

Verbindliche Quelle: `system/converge-kernel/app-development-specs/DESIGN_SYSTEM.md` (Abschnitt „Page-Layout — zentrierte Container").

## Kein App-Header — Titel/Status/Aktionen gehören in den Footer (Pflicht)

Der **efa-one-Kernel liefert bereits eine Header-Leiste** (App-Name, Hilfe-/Settings-Icon,
Chat, Benachrichtigungen, Benutzer) **inklusive Zurück-Navigation** (`CONVERGE_GO_BACK`).
Eine App darf **keine eigene seitenweite Header-/Titelleiste** rendern — sonst stehen zwei
Header und zwei Zurück-Pfeile untereinander.

**Verboten** (außer der User verlangt es ausdrücklich):
- Eine sticky/top `<header>`-Leiste mit App-Titel, Statusanzeige und primären Aktionen.
- Ein eigener „Zurück"-Button/Pfeil (der Kernel macht das über `CONVERGE_GO_BACK`).
- Eine `<h1>` mit dem App-Namen (der Kernel zeigt ihn schon).

**Stattdessen:** Seiten-Titel/-Status und primäre Aktionen (Speichern, Abschließen,
Export, „+ Neu", Aktualisieren …) in einen **fixierten Footer** unten. Muster:
`apps/converge-kaution` `KautionFooter.tsx` bzw. `apps/converge-geoskript`
`ReportFooter.tsx`.

**Layout-Gerüst (Content scrollt, Footer bleibt):**

```tsx
<div className="flex flex-col h-full">
  <div className="flex-1 overflow-auto">
    <div className="p-6 max-w-[100rem] mx-auto">{/* Inhalt */}</div>
  </div>
  <footer className="border-t border-[var(--color-border)] bg-[var(--color-surface)] px-6 py-3 flex items-center justify-between gap-4">
    <div>{/* Titel + Status-Badge + Hinweis */}</div>
    <div className="flex items-center gap-2">{/* primäre Aktionen */}</div>
  </footer>
</div>
```

**Ausnahme:** `RecordDialog`-Modals haben weiterhin ihren eigenen Titel im Modal-Kopf —
das ist **kein** seitenweiter Header und bleibt erlaubt. Nur ein expliziter User-Wunsch
(„mach mir hier einen Header") rechtfertigt eine eigene Kopfleiste.

## Sprechende URLs und Detailseiten (Pflicht, seit 11.11.2026)

Jede Ansicht, die jemand teilen, als Lesezeichen speichern oder nach F5 wiederfinden
will, hat einen **eigenen, lesbaren Pfad**. Das ist die Vorgabe für alle efa-Apps.
Ein Geschäftsobjekt öffnet sich deshalb auf einer **eigenen Seite unter seiner Nummer**,
nicht in einem Dialog. Beispiel: Geschäftspartner unter `/bp/0000010100/`.

**Technik (liefert das Template, nicht ändern):** `HashRouter` plus
`notifyRouteChange(location.pathname + location.search)` in `App.tsx`. Der Kernel zeigt die innere Route als
`https://<instanz>/#/app/<serviceKey>/<pfad>` in seiner Adresszeile, öffnet die App beim
Aufruf des Links direkt dort und reicht den Pfad als Hash ins iframe
(`/apps/<serviceKey>/#/<pfad>`). Ein `BrowserRouter` verliert den Pfad, und ohne
`notifyRouteChange` steht in der Adresszeile nur die App. Andere Apps springen mit
`navigateToApp('<serviceKey>', { path: '/<kürzel>/<nummer>/' })` direkt auf ein Objekt.
Der Widget-Pfad einer Kachel lautet entsprechend `#/widget`.

**Pfade bilden:**

| Ansicht | Pfad | Beispiel |
|---|---|---|
| Übersicht (Startseite) | `/` | Partnerliste |
| Detailseite | `/<kürzel>/<fachlicher Schlüssel>/` | `/bp/0000010100/`, `/vertrag/V-2026-0042/` |
| Anlegen | `/<kürzel>/neu/` | `/bp/neu/` |
| Sektion, Einstellungen | `/<bereich>[/<unterbereich>]` | `/settings/rollen` |

- Kürzel klein, kurz, fachlich (`bp` für Geschäftspartner, `vertrag`, `geraet`), ohne
  Umlaute. Keine generischen Wörter wie `/item/` oder `/detail/`.
- Schlüssel ist die **Nummer, die Menschen kennen** (Partner-, Vertrags-,
  Rechnungsnummer). Eine UUID nur, wenn das Objekt keine Nummer hat. Für den Abruf über
  die Nummer bekommt das Backend einen Endpunkt `GET /api/<objekte>/by-number/:nummer`.
- Alle Pfade an **einer** Stelle (`frontend/src/lib/routes.ts`) als Funktionen
  (`partnerPath(nummer)`); kein Pfad als String-Literal in Komponenten.

**Zurück und Aktualisieren (Pflicht, seit 22.12.2026):** Nach dem Aktualisieren des Browserfensters
und nach Browser-Zurück steht dieselbe Ansicht wieder da: gleiche Seite, gleicher Reiter,
gleicher Filter. Niemand landet plötzlich woanders.

- Reiter, Filter und Umschalter einer Seite stehen in der Adresse (`?tab=…`, `?umfang=…`), nie nur
  in `useState`: `useUrlState` aus `@efa-one/sdk/frontend/urlState` (ab SDK 2.3.0). Der Hook setzt mit
  `replace`, ein Reiterwechsel ist also kein eigener Schritt im Verlauf.
- `notifyRouteChange` meldet Pfad **und** `location.search`. Der Kernel öffnet nach dem Aktualisieren
  nur die gemeldete Adresse; ohne `search` fällt die Seite auf den ersten Reiter zurück.
- Was eine Seite anzeigt, liest sie aus Pfad und Adresse, nie aus dem Zustand der vorigen Seite.
- Der Zurück-Button im efa-Header ist davon ausgenommen: Er führt weiter zur Übersicht der App und
  von dort zum Dashboard (siehe „CONVERGE_GO_BACK“).
- Nicht in die Adresse: offene Dialoge, ungespeicherte Eingaben und personenbezogene Suchbegriffe.

```tsx
import { useUrlState } from '@efa-one/sdk/frontend/urlState';
const [tab, setTab] = useUrlState('tab', 'ueberblick', ['ueberblick', 'termine'] as const);
```

**Wann Seite, wann Dialog:**

- **Eigene Seite:** Geschäftsobjekte mit eigener Nummer, mit Reitern oder mit Unterlisten
  (Partner mit Adressen und Ansprechpartnern, Vertrag mit Positionen, Silo mit Dokumenten).
- **`RecordDialog`** (siehe „Detail-Dialog" unten) nur für kleine Einträge **ohne eigene
  Adresse**: Einstellungen, Kataloge (Rollentypen, Kategorien), Unterpositionen auf einer
  Detailseite (eine Adresse des Partners).

**UX-Vertrag der Detailseite** (gleich wie beim Dialog, nur als Seite):

1. Klick auf eine Listen-Zeile navigiert auf `/<kürzel>/<nummer>/`. Die Seite öffnet
   **lesend** (Label-Wert-Liste).
2. Titel (Nummer, Name, Status-Badge) links im **fixierten Footer**, Aktionen rechts
   (siehe „Kein App-Header"): lesend „Bearbeiten" (`Pencil`) plus „Weitere" (`…`-Menü mit
   Archivieren, Löschen); bearbeitend „Anzeigen" (`Eye`, verwirft Eingaben) und
   „Speichern". Kein Auto-Save.
3. „+ Neu" in der Übersicht navigiert auf `/<kürzel>/neu/`. Nach dem Anlegen
   `navigate(<neuer Pfad>, { replace: true })`, damit „Zurück" nicht im leeren Formular landet.
4. Der Zurück-Button im efa-Header führt (`CONVERGE_GO_BACK` → `navigate('/')`) zur Übersicht,
   Browser-Zurück auf die Ansicht davor. Kein eigener Zurück-Button.
5. Unbekannte Nummer → `EmptyState` „<Objekt> <nummer> nicht gefunden" mit Button zur
   Übersicht. Kurzform der Nummer (`/bp/10100/`) auf die volle Form ersetzen
   (`replace: true`), nicht doppelt laden.
6. `/<kürzel>/neu/` ohne Schreibrecht → `<Navigate to="/" replace />`.
7. Fehlerbanner als `Alert` **über** dem scrollenden Bereich (`shrink-0`), wie beim Dialog.
8. Test-Markierungen: `data-efa-page="record"` und `data-efa-mode` am Seiten-Container,
   `data-efa-action="edit" | "view" | "save" | "cancel"` an den Footer-Buttons.

```tsx
// App.tsx
<Route path="/" element={<ItemsPage user={user} />} />
<Route path="/vertrag/:number" element={<ItemPage user={user} />} />

// lib/routes.ts
export const itemPath = (nr: string) => `/vertrag/${encodeURIComponent(nr)}/`;
export const NEW_ITEM_PATH = itemPath('neu');

// ItemsPage.tsx: Übersicht navigiert nur
<DataTable … onRowClick={(it) => { void navigate(itemPath(it.number)); }} />

// ItemPage.tsx: Gerüst
const { number = '' } = useParams<{ number: string }>();
const isNew = number === 'neu';
// lädt per GET /api/items/by-number/:number, 404 → „nicht gefunden"
<div className="flex flex-col h-full" data-efa-page="record" data-efa-mode={mode}>
  {error && <div className="shrink-0 px-6 pt-4"><div className="max-w-4xl mx-auto"><Alert variant="error" onDismiss={() => setError('')}>{error}</Alert></div></div>}
  <div className="flex-1 overflow-auto"><div className="p-6 max-w-4xl mx-auto">{/* Tabs + Inhalt */}</div></div>
  <footer className="shrink-0 border-t border-[var(--color-border)] bg-[var(--color-surface)] px-6 py-3 flex items-center justify-between gap-4">
    <div>{/* Nummer, Name, Badge */}</div>
    <div className="flex items-center gap-2">{/* Bearbeiten | Anzeigen + Speichern | Abbrechen + Anlegen */}</div>
  </footer>
</div>
```

Die Übersicht lädt weiter mit `useRecords` (nur `rows`, `loading`, `loadError`, `reload`);
Anlegen, Bearbeiten und Löschen laufen auf der Detailseite.

## Detail-Dialog (für kleine Einträge ohne eigene Adresse)

Geschäftsobjekte bekommen eine **Detailseite** mit sprechender URL (siehe „Sprechende URLs
und Detailseiten" oben). Der Dialog bleibt für kleine Einträge ohne eigene Adresse:
Einstellungen, Kataloge, Unterpositionen auf einer Detailseite. Wo er verwendet wird,
**muss** er dieses einheitliche Read-/Edit-Verhalten implementieren. `RecordDialog` +
`useRecords` aus `@efa-one/sdk/frontend/ui` kapseln es bereits.

**UX-Vertrag:**

1. **Klick auf eine Listen-Zeile** → öffnet einen Dialog im **Read-Modus** mit
   den Werten als Label-Wert-Liste (read-only). Kein direkter Sprung in einen Editor.
2. **Stift-Icon (Pencil)** im Read-Dialog (oben rechts im Body **und** als
   „Bearbeiten"-Button im Footer) → wechselt denselben Dialog in den **Edit-Modus**.
3. **„+"-Button** über der Liste → öffnet den Dialog direkt im **Create-Modus**.
4. Aktions-Spalte rechts in der Zeile enthält **nur** destruktive/Sonder-Aktionen
   (Trash, Health-Refresh). Edit ist **kein Icon in der Zeile**, sondern erfolgt
   immer über Klick → Read → Stift. `e.stopPropagation()` für Sonder-Buttons.

**Warum:**

- Verhindert versehentliche Edits durch Mis-Clicks.
- Macht Werte überall einsehbar, auch wenn der User keine Edit-Permission hat.
- Eine Komponente je Eintrag für Lesen und Bearbeiten, kein Wechsel zwischen Lese- und
  Bearbeiten-Seite (gilt genauso für die Detailseite).

**Verwendung (`useRecords` + `RecordDialog`, ab SDK 1.26):**

Den Ablauf (Liste laden, Anlegen, Lesen, Bearbeiten, Löschen mit Bestätigung)
**nicht selbst verdrahten**, sondern `useRecords` nehmen. Frei geschriebene
`save()`-Funktionen sind die häufigste Fehlerquelle: z. B. bricht ein
`if (open.id === 'new') return;` das Anlegen still ab, ohne dass TypeScript es
merkt. Die App liefert nur Spalten, Formularfelder und die Abbildung Eintrag ↔ Formular.

```tsx
import { Plus } from 'lucide-react';
import { Button, ConfirmDeleteDialog, DataTable, Input, RecordDialog, useRecords, type ColumnDef } from '@efa-one/sdk/frontend/ui';
import { getApiBase } from '../convergeApi';

interface Item { id: string; name: string; note: string | null }
interface ItemForm { name: string; note: string }

const canWrite = user.permissions?.includes('<sk>.write') ?? false;   // bzw. Helfer der App
const columns: ColumnDef<Item>[] = [{ id: 'name', label: 'Name', accessor: (it) => it.name }];

const records = useRecords<Item, ItemForm>({
  endpoint: '/api/items',             // GET Liste, POST anlegen, PUT /:id, DELETE /:id
  apiBase: getApiBase,                // Pflicht: sonst gehen die Anfragen an die Plattform
  emptyForm: () => ({ name: '', note: '' }),
  toForm: (it) => ({ name: it.name, note: it.note ?? '' }),
  toPayload: (f) => ({ name: f.name.trim(), note: f.note.trim() || null }),
  required: ['name'],                 // sperrt „Erstellen"/„Speichern", solange leer
  editable: canWrite,                 // ohne Schreibrecht nur lesen (kein Stift)
  // openIn: 'edit',                  // Klick öffnet direkt im Formular statt erst lesend
  // validate: (f) => (… ? 'Meldung' : null),   // weitere Prüfung → Fehlerbanner
});

{canWrite && <Button onClick={records.openCreate}><Plus className="w-4 h-4" />Neu</Button>}

<DataTable
  listId="items.list"
  rows={records.rows}
  columns={columns}                   // Aktions-Spalte: records.requestDelete(row)
  rowKey={(it) => it.id}
  onRowClick={records.openRecord}     // öffnet im Lesemodus, Stift → Bearbeiten
/>

<RecordDialog
  {...records.dialogProps}            // open, mode, readOnly, onSave (POST bzw. PUT), saving, error …
  title={records.current?.name ?? 'Neuer Eintrag'}
  readContent={
    <dl className="space-y-3">
      <div className="grid grid-cols-[140px_1fr] gap-3">
        <dt className="text-xs text-[var(--color-text-muted)]">Name</dt>
        <dd className="text-sm">{records.current?.name ?? '–'}</dd>
      </div>
    </dl>
  }
  editContent={
    <Input value={records.form.name} onChange={(e) => records.setField('name', e.target.value)} />
  }
/>

<ConfirmDeleteDialog {...records.deleteDialogProps} itemName={records.deleteTarget?.name} />
```

Liste, Ladefehler und Ladezustand kommen aus `records.rows`, `records.loadError`
(Banner: `<Alert variant="error" onDismiss={records.dismissLoadError}>`), `records.loading` (nur beim ersten Laden; danach bleibt die Tabelle beim Neuladen stehen).
Nach jedem Speichern und Löschen lädt die Liste selbst neu.
Serverfehler (`{ "error": "…" }`) erscheinen als Banner im Dialog. Nicht zusätzlich
`mode`/`onModeChange`/`readOnly` an den `RecordDialog` geben: der Modus ergibt sich aus
`openCreate` bzw. `openRecord`, `openIn`, `editable` und dem Stift (ab SDK 1.27).

`RecordDialog` allein (ohne `useRecords`) bleibt möglich, etwa für Einträge ohne
eigenen REST-Endpunkt: `open={{ id: 'new' }}` öffnet zum Anlegen, `onSave(mode)`
bekommt `'create'` oder `'edit'` und muss in **beiden** Fällen speichern.

**Boolean-Felder (z. B. `is_default`):**
- Read: als „Ja"/„Nein" anzeigen
- Edit: als **Schalter** (`Switch` aus `@efa-one/sdk/frontend/ui`), niemals als Text-Input
  und nicht als Checkbox (die bleibt der Zeilen-Auswahl und Bestätigungen vorbehalten)
- Beim Submit: **immer** mitsenden (auch `false`), damit der User einen Default
  deaktivieren kann.

**API-Keys / Passwörter:**
- Backend: nie den Klartext zurückgeben, nur „gesetzt: Ja/Nein" (`has_secret`,
  `apiKeySet` …). Beim Speichern gilt: Feld fehlt oder ist leer = behalten, neuer
  Wert überschreibt.
- Edit: immer `SecretInput` aus `@efa-one/sdk/frontend/ui` (ab SDK 1.33) mit
  `isSet={has_secret}`, `value` startet als `''`. Ist ein Geheimnis gespeichert,
  steht eine feste Reihe Punkte im Feld; ohne gespeichertes Geheimnis bleibt es leer.
  Mitschicken nur, wenn `value` nicht leer ist. Ab SDK 1.34 deckt ein Auge die neue
  Eingabe auf (nie den gespeicherten Wert); kein eigenes Passwortfeld mit Auge bauen.
- **Kein** Hinweis „leer lassen = unverändert" / „leer lassen, um zu behalten" am
  Feld und kein leeres Feld mit `placeholder="••••"`: die Punkte zeigen, dass etwas
  gespeichert ist. Ein Geheimnis entfernen, wo das fachlich geht, über einen eigenen
  Button „Entfernen", nicht über ein geleertes Feld.

```tsx
<FormField label="API-Key">
  <SecretInput isSet={settings.apiKeySet} value={apiKey} onValueChange={setApiKey} />
</FormField>
// Speichern: { ...rest, ...(apiKey ? { apiKey } : {}) }
```

**Validierungs-/Speicherfehler:** das `error`-Prop von `RecordDialog` nutzen —
das Banner wird lesbar und **oben, außerhalb des Scrolls** gerendert (sichtbar,
egal wie weit unten der Speichern-Button steht). Beim erneuten Speichern
`setError('')` setzen; optional `onErrorDismiss` fürs „×".

```tsx
const [error, setError] = useState('');

<RecordDialog
  /* … */
  error={error}
  onErrorDismiss={() => setError('')}
  onSave={async (mode) => {
    setError('');
    if (!form.name?.trim()) { setError('Name ist erforderlich'); return; }
    try { /* POST/PATCH */ } catch (e) { setError('Speichern fehlgeschlagen'); }
  }}
/>
```

Fehler **nie** als weggescrolltes Element oben im `editContent` und **nie** mit
`bg-[var(--color-danger)] bg-opacity-10` (Rot-auf-Rot) rendern — siehe Regel unter
„UI components".

## Listen-Verhalten (Pflicht)

Jede Liste/Tabelle innerhalb einer efa-app **muss** den folgenden
einheitlichen UX-Vertrag erfüllen — **ohne Ausnahme**.

Die zentrale `DataTable` kommt aus dem SDK — **`@efa-one/sdk/frontend/ui`**
(kein vendored `components/ui/DataTable.tsx` + `hooks/useViewPreferences.ts` mehr;
Fixes/Features propagieren per SDK-Version-Bump in alle Apps):

```tsx
import { DataTable, type ColumnDef } from '@efa-one/sdk/frontend/ui';
import { createViewPreferencesClient } from '@efa-one/sdk/frontend/viewPreferences';
import { getApiBase } from '../convergeApi';

// Persistenz-Adapter EINMAL erzeugen (stabil halten, nicht pro Render):
const viewPrefs = createViewPreferencesClient({ apiBase: getApiBase });

<DataTable
  listId="items.list"
  rows={rows}
  columns={columns}
  rowKey={(r) => r.id}
  persistence={viewPrefs}   // ohne diese Prop: Ansicht rein In-Memory
/>
```

Die Ansicht (Spalten/Sort/Filter/Gruppierung) persistiert der injizierte
`persistence`-Adapter. Der Standard-Client spricht den plattformweiten Endpoint
`GET/PUT/DELETE /api/view-preferences/:listId`. Backend-seitig braucht jede
verwendende App daher die Tabelle `view_preferences` und die Route
`backend/src/routes/viewPreferences.ts`. Beides liegt seit Template 1.31.0 fertig bei, für
PostgreSQL und SQLite. (Ohne `persistence`-Prop läuft die DataTable auch ohne dieses
Backend — dann nur nicht persistent.)

**Verzicht ist kein Default mehr.** Wer eine neue Liste schreibt und den
Vertrag nicht erfüllt, baut sie noch einmal — das ist explizit beschlossen,
nachdem mehrere Apps inkonsistente Listen produziert haben.

**UX-Vertrag (sechs Punkte):**

1. **Auswahl-Spalte links:** Checkbox je Zeile + Master-Checkbox im Header
   (alle/keine). Markierte Zeile bekommt eine Theme-Hintergrundfarbe
   (CSS-Variable `--color-primary` mit geringer Opazität, bleibt im Hover/Focus
   erkennbar).
2. **Bulk-Aktionen:** Aktionen, die **keine pro-Item-Eingabe** brauchen
   (z. B. Löschen, Aktivieren, Tag setzen mit globalem Wert), wirken auf die
   markierten Zeilen. Bulk-Bar erscheint, sobald ≥ 1 Item markiert ist.
   Destruktive Bulk-Aktionen behalten den **Bestätigungsdialog** — „ohne
   Dialog" meint hier „ohne pro-Item-Eingabe", nicht „ohne Bestätigung".
3. **Spalten-Header als Trigger:** Klick auf eine Spalten-Überschrift öffnet
   ein `Popover`/`DropdownMenu` (SDK) mit:
   - Sortieren aufsteigend
   - Sortieren absteigend
   - Filtern → öffnet einen Spalten-Filter-Dialog (typabhängig:
     Text-Match, Zahl-Range, Datum-Range, Bool, Enum-Multi-Select)
   - Spalte ausblenden
4. **Zahnrad oben rechts:** `Settings`-Icon öffnet ein Popover mit dem
   **Spalten-Inventar** — alle Spalten inkl. ausgeblendeter, als
   Checkboxes umschaltbar; Reihenfolge per Up/Down-Icons. Zusätzlich (ab
   SDK 1.20.0) in der Kopfzeile: Spalte am Griff (rechts in der Zelle, bei
   Hover) per Drag & Drop verschieben, Breite an der rechten Kante ziehen
   (Doppelklick bzw. „Standardbreite" im Spaltenmenü = zurück zum Code-Default,
   Pfeiltasten auf der fokussierten Kante).
5. **Benutzer-persistierte Ansicht:** Spalten-Sichtbarkeit, -Reihenfolge,
   -Breiten, aktive Sortierung und aktive Filter werden **pro Liste pro User**
   persistiert. Persistenz **App-lokal in der App-DB** über die Tabelle
   `view_preferences` und den injizierten `persistence`-Adapter der
   `DataTable` (`createViewPreferencesClient` aus
   `@efa-one/sdk/frontend/viewPreferences`). Keine zentrale Kernel-Tabelle,
   keine `localStorage`-Persistenz.
6. **Default-Ansicht + „Zurücksetzen":** Jede Liste deklariert ihre
   Default-Konfiguration im Code. Ein „Zurücksetzen"-Button im
   Zahnrad-Popover stellt die Default-Ansicht wieder her **und** löscht
   den persistierten Eintrag für diese `list_id` aus `view_preferences`.

7. **Mobil (≤ 640px) automatisch als Karten:** Die `DataTable` erkennt die
   Mobil-Schwelle selbst (`useIsMobile`, `max-width: 640px` = Tailwind `sm`) und
   rendert dann statt des Spalten-Grids je Zeile eine **gestapelte Label/Wert-Karte**;
   die Grid-Kopfzeile weicht einer kompakten Toolbar („Alle" + Zahnrad). Die
   Spaltenauswahl wirkt weiter — ausgeblendete Spalten erscheinen auch in der Karte
   nicht. **Apps müssen dafür nichts tun** und dürfen den Zweig nicht nachbauen:
   kein eigenes `useIsMobile ? <Cards/> : <DataTable/>`. Wer `width`-Angaben an
   Spalten vergibt, plant nur den Desktop — mobil sind sie wirkungslos.
   Der Hook ist zusätzlich als `useIsMobile` aus `@efa-one/sdk/frontend/ui`
   exportiert; App-lokale Kopien davon sind abzulösen, damit die Schwelle
   plattformweit an einer Stelle steht.
8. **Export (ab SDK 1.22.0):** Im Zahnrad stehen „Excel" und „CSV" (Trennzeichen
   `;`, UTF-8 mit BOM). Exportiert wird immer die **aktuelle Ansicht**: gefilterte
   und sortierte Zeilen, nur sichtbare Spalten in ihrer Reihenfolge (bei
   Gruppierung in Gruppen-Reihenfolge, auch zugeklappte Gruppen). Im .xlsx ist die
   Kopfzeile fett, grau hinterlegt, gerahmt, fixiert und mit Autofilter; Zahlen
   und Datumswerte sind echte Excel-Werte. Exportiert wird der `accessor`-Wert,
   nicht der `cell`-Renderer — Codes eines multi-select-Filters erscheinen mit
   ihrer Beschriftung. Wo der Rohwert nicht taugt: `exportValue` an der Spalte;
   reine Aktions-Spalten bekommen `exportable: false`. `exportFileName` setzt den
   Dateinamen (sonst die `listId`), `exportable={false}` an der Tabelle blendet den
   Export aus (z. B. ohne `{app}.can-export`). CSV-typisch verliert Excel beim
   Öffnen führende Nullen (PLZ `01067`) und Stellen langer Ziffernfolgen und zeigt
   das Schutz-`'` vor `+49 …` an — für solche Daten den Excel-Export nehmen.

**Datumsspalten (ab SDK 1.20.0):** `type: 'date'` (→ `07.10.2026`) bzw.
`type: 'datetime'` (→ `07.10.2026, 16:30`) an der `ColumnDef` setzen und im
`accessor` den Rohwert (ISO-String, Epoch-ms, `Date`) liefern — **keinen** `cell`-
Renderer mit `toLocaleDateString` (der liefert `7.10.2026`). Die Tabelle formatiert
dann selbst, sortiert chronologisch, gruppiert nach Tag, und der Textfilter trifft
die angezeigte Schreibweise. Wer trotzdem einen eigenen `cell` braucht (z. B. für
Styling), formatiert darin über `formatDate`/`formatDateTime` aus
`@efa-one/sdk/frontend/format` und setzt `type` trotzdem — für Sortierung und Filter.

**Pflichtfeld pro Liste:** stabile `list_id` (z. B. `'invoices.list'`,
`'users.list'`) als Schlüssel für `view_preferences`. Niemals zufällige
oder UI-Pfad-abhängige IDs verwenden — sonst verlieren User ihre Ansicht
bei Refactorings.

**Backend-Mindestanforderung** für jede App mit Listen:

- DB-Tabelle `view_preferences` (liegt bei; Bestands-Apps nennen sie `{app}_view_preferences`)
- Routen `GET/PUT/DELETE /api/view-preferences/:listId` (liegen bei: `routes/viewPreferences.ts`)

**Frontend-Mindestanforderung:**

- Spalten als `ColumnDef[]` mit stabilen `id`s deklarieren (Werte werden persistiert)
- `DataTable` aus `@efa-one/sdk/frontend/ui` mit stabiler `listId` verwenden
- `persistence={createViewPreferencesClient({ apiBase: getApiBase })}` für die
  benutzer-persistierte Ansicht (Sortier-/Filter-/Ausblenden-Popover + Zahnrad-
  Spalten-Inventar + Zurücksetzen liefert die Komponente bereits)

## Compose-Allowlist des Kernels (verbindlich)

Der Kernel-Deployer extrahiert `docker-compose.yml` aus deinem Backend-Image und schreibt
sie auf die Host-VPS — er hält dabei `docker.sock`. Seit dem Umbau von Deny- auf Allowlist
(Sicherheits-Audit 26.08.2026, Funde #04, #14–#20) wird die Compose vor dem Schreiben mit
`docker compose config` normalisiert und gegen eine **Allowlist** geprüft: **alles, was
nicht ausdrücklich erlaubt ist, lehnt der Deploy ab** — mit 400 statt mit einem halb
aufgesetzten Stack. Dasselbe Gate greift beim Restart eines bestehenden Stacks.

**Erlaubte Top-Level-Schlüssel:** `services`, `networks`, `volumes` (plus `x-…`).
Nicht erlaubt sind u. a. `secrets`, `configs`, `include`, `version` — und **`name`**:
der Projektname folgt dem Stack-Verzeichnis.

**Erlaubte Service-Schlüssel:** `image` (Pflicht!), `build`, `command`, `entrypoint`,
`environment`, `env_file`, `expose`, `ports`, `volumes`, `tmpfs`, `networks`, `depends_on`,
`restart`, `healthcheck`, `init`, `read_only`, `stop_grace_period`, `labels`, `profiles`,
`container_name`, `working_dir`, `hostname`, `cap_drop`, `security_opt`, `mem_limit`,
`cpus`, `pids_limit`, `shm_size`, `logging`.

**Nicht erlaubt** (Auswahl): `privileged`, `cap_add`, `devices`, `network_mode`, `pid`,
`ipc`, `userns_mode`, `cgroup_parent`, `sysctls`, `ulimits`, `user`, `group_add`,
`extra_hosts`, `dns`, `secrets`, `configs`, `extends`, `volumes_from`, `runtime`.

Zusätzliche Wert-Regeln, an denen man in der Praxis hängenbleibt:

| Regel | Warum |
|---|---|
| **Jeder** Service braucht ein `image:` — `build:` allein reicht nicht | ein Service ohne `image` passiert die Registry-Allowlist nie; der Deployer fährt `up --no-build`, dein `build:`-Block ist auf dem Host also ohnehin inert |
| `build.context` muss im Stack-Verzeichnis liegen, `dockerfile_inline` ist verboten | der Kontext würde die `.env` mit den Plattform-Secrets mit-tarren |
| `ports:` nur am Service **`frontend`**, höchstens **einer** im ganzen Stack, Host-Port ≥ 1024, **`host_ip` muss `127.0.0.1` sein** | alles andere umginge den Gateway (Caller-Auth, Provenance-Token, Permissions). Der Host-Port ist für `appType: internal` ohnehin unbenutzt — die Kachel lädt `/apps/{key}/`. Ohne `host_ip` veröffentlicht Docker auf `0.0.0.0` und legt seine DNAT-Regeln vor die Host-Firewall (ufw wird von den DOCKER-iptables-Ketten umgangen) — der Port wäre direkt aus dem Internet erreichbar (Fund #15, Stufe P2) |
| Bind-Mounts nur **innerhalb** des Stack-Verzeichnisses (kein `../`, kein absoluter Pfad), nicht auf `.env`/`docker-compose.yml` | `../.secrets` ist der Master-Vault mit `JWT_PRIVATE_KEY` |
| Benannte Volumes müssen top-level deklariert sein und dürfen dort **nur** `name`/`labels` tragen | `driver_opts: {type: none, device: /, o: bind}` mountet Host-`/` |
| `env_file:` nur auf Pfade im Stack-Verzeichnis (praktisch `.env`), keine Variablen darin | sonst liest Compose einen beliebigen Host-Pfad und inlined ihn nach `environment:` |
| `security_opt:` nur `no-new-privileges:true` und `seccomp=./<relativ>` | `unconfined` ist ausschließlich dem Service `sandbox` vorbehalten (bubblewrap) |
| `converge-net` ist das einzige erlaubte externe Netz; Aliase dürfen keine Plattform-Namen sein | ein Alias `converge-access-backend` finge fremde S2S-Aufrufe ab |
| `container_name` muss mit dem Projektnamen (= `serviceKey`) beginnen | sonst beansprucht die App den Namen eines Plattform-Containers |

Geprüft wird das **interpolierte** Dokument: `privileged: ${PRIV:-true}`, `<<:`-Merge-Keys
und `!override`-Tags helfen also nicht. Sidecar-Dateien, die die Compose relativ
referenziert, gehören nach `stack-files/` (werden pfadtreu ins Stack-Verzeichnis
gespiegelt). Verbindliche Quelle: `apps/converge-kernel/backend/src/services/composePolicy.ts`.

## Network rules (do not change)

**Standard-Stack (3 Container):**
- `database` service: only on `app-internal`, **never** `converge-net`
- `frontend` service: darf als **einziger** Service ein `ports:`-Mapping haben — höchstens eines im ganzen Stack, Host-Port ≥ 1024, gebunden an `127.0.0.1` (`"127.0.0.1:${FRONTEND_PORT}:8080"`). Der Kernel lehnt jeden anderen veröffentlichten Port sowie jede andere Bindeadresse ab (siehe „Compose-Allowlist des Kernels")
- `backend` service: `expose:` only (no host port needed)
- Build context in `docker-compose.yml`: repo root (so one context sees both `backend/` + `frontend/` package*.json + src; `@efa-one/sdk` comes via `npm ci`)

**Single-Container-Stack:**
- Genau **ein** Service, der **`backend` heißen muss** (sonst findet die Kernel-Discovery
  ihn nicht — sie sucht das Label `com.docker.compose.service=backend` bzw. Port 3001).
- `expose: "3001"` only, im `converge-net` mit app-spezifischem Alias. **Kein** `ports:`-Mapping
  nötig — das Gateway routet `/apps/{serviceKey}/` intern via Docker-DNS auf `:3001`.
- **Kein** `database`-Service, **kein** `app-internal`-Netz (SQLite ist In-Process).
- `SERVE_STATIC=true` ist Pflicht, damit dieser eine Container die SPA mit ausliefert.
- Build context in `docker-compose.single.yml`: repo root (backend + frontend aus einem Kontext; `@efa-one/sdk` kommt via `npm ci`).

### Routing contract for embedded apps (mandatory)

Requests to your app always pass through (Standard-Stack) two proxy hops:

1. efa-one gateway: `/apps/{serviceKey}/...`
2. App frontend nginx: `/api/*`, `/health` -> app backend (`:3001`); `/dev/*` answers 404

Im **Single-Container-Stack** entfällt Hop 2: Das Gateway routet `/apps/{serviceKey}/`
direkt auf den backend-Container (`:3001`), der SPA **und** `/api` selbst bedient. Es gibt
keine `frontend/nginx.conf` zu pflegen. Der relative `getApiBase()`-Pfad (`/apps/{key}/api/...`)
funktioniert in beiden Varianten unverändert.

`getApiBase()` ist der Pfad, unter dem die App selbst läuft (`ownApiBase` in
`hooks/useConvergeAuth.ts`). Dorthin geht beim Anmelden auch das Plattform-Token. Der
`serviceKey` aus `CONVERGE_AUTH` zählt nur, wenn die URL keinen Gateway-Pfad hat.

To avoid cross-app misrouting on shared `converge-net`, never use `proxy_pass http://backend:3001`.

- In `frontend/nginx.conf`, set a unique backend upstream host (template default: `template-backend`).
- In `docker-compose.yml`, add the same host as alias on `backend -> networks -> converge-net -> aliases`.
- When copying this template, replace `template-backend` with your app-specific alias (for example `converge-myapp-backend`) in both files.
- Frontend API calls must stay on relative paths (`/api/...`) and use `getApiBase()`; do not hardcode `/apps/...` in business code.

## Naming-Konventionen

Drei Identifier kommen vor, die unterschiedliche Regeln haben:

| Identifier | Wo | Erlaubt | Beispiel |
|---|---|---|---|
| GitHub-Repo-Name | github.com | Hyphens ok (GitHub-Standard) | `efa-foo-bar` |
| `service_key` / `SERVICE_KEY` (App-Identität in efa-one) | `x-converge`-Block, App-`.env`, Tile | nur `[a-z][a-z0-9_]{1,63}` — **keine Hyphens** | `efa_foo_bar` |
| GHCR-Image-Basename | `ghcr.io/<org>/<basename>-{backend,frontend}` | identisch zu `service_key` | `efa_foo_bar-backend` |

Der (optionale) mitgelieferte Workflow `.github/workflows/docker-image.yml` normalisiert
den GitHub-Repo-Namen automatisch (Hyphens → Underscores), bevor er ihn als
Image-Namen verwendet — der Repo darf weiterhin der GitHub-Konvention folgen. Wer
selbst baut, wählt den Image-Namen direkt in Underscore-Form.

Bestands-Apps von efa one tragen noch das `converge_`-Präfix (z. B. `converge_chat`); neue
Apps nicht.

**Wichtig:** `SERVICE_KEY` in der App-`.env`, der `service_key` im
`x-converge`-Block der OpenAPI-Spec und der GHCR-Image-Basename müssen
identisch sein und der Underscore-Form folgen. Hintergrund: der
efa-one-Deployer leitet den `serviceKey` aus dem Image-Namen ab und prüft ihn
gegen `/^[a-z][a-z0-9_]{1,63}$/` — Hyphens werden mit `HTTP 500` abgelehnt.

## Docker build notes

- **Kernel-Mindestversion (`LABEL one.efa.min-kernel`, Pflicht):** Das Backend-Image (bzw. das eine Image der
  Single-Container-Variante) trägt in der Runtime-Stage `LABEL one.efa.min-kernel="vX.Y.Z"`: die niedrigste
  Kernel-Version, mit der die App läuft. Das efa Portal liest das Label beim Freigeben einer Version und startet
  kein Update, dessen Ziel-Kernel älter ist; `efa-agent` prüft es auf der Instanz noch einmal. **Wer eine neue
  Kernel-Schnittstelle nutzt (neuer Endpoint, neue Permission, SDK-Bump mit Kernel-Voraussetzung), hebt das Label
  im selben PR.** Format genau `vX.Y.Z` (oder `vX.Y.Z-rc.N`); ein ungültiger Wert blockiert die Freigabe, ein
  fehlendes Label heißt „keine Mindestversion bekannt“. Das Label muss schon beim Build auf `main` stimmen:
  Release ist ein Retag (`crane tag`), danach lässt es sich nicht mehr ändern, ohne den Digest zu ändern.
- **DB-Treiber:** `DB_DRIVER` (`postgres` Default | `sqlite`) schaltet `backend/src/db.ts`.
  `backend/src/dbSqlite.ts` ist ein `pg.Pool`-kompatibler SQLite-Adapter auf dem in Node
  eingebauten `node:sqlite` (lazy `require`, nur bei `sqlite` geladen). Kein npm-Paket, kein
  Native-Modul: **better-sqlite3 nicht wieder aufnehmen**, es muss auf Alpine beim Bauen
  übersetzt werden und braucht dafür Compiler und Netz (Studio-Builds auf Kundeninstanzen
  sind daran gescheitert, 07.12.2026). Schema-Init (`db/init.ts`) wählt das Schema-File
  treiber-abhängig (`schema.sql` vs. `schema.sqlite.sql`).
- **Single-Container (`Dockerfile.single`):** baut Frontend (Vite) + Backend (tsc) und bündelt
  beides in ein Node-Image; die SPA landet unter `/app/public` und wird via `SERVE_STATIC=true`
  von Express ausgeliefert. Das Runtime-Image braucht keine Build-Toolchain
  (`npm ci --omit=dev`, danach wird npm entfernt).
- `ENVIRONMENT` comes from `.env` (`env_file`); `.env.example` ships `production`. Only `ENVIRONMENT=development` outside a built image (`NODE_ENV` not `production`) enables `/dev/token`, i.e. only with `npm run dev`; the frontend nginx answers `/dev/` with 404
- Backend Dockerfile: `rootDir: ".."` in tsconfig means tsc output lands in `dist/backend/src/` (not `dist/src/`). CMD and asset copy paths must use `dist/backend/src/`
- Frontend Dockerfile: uses `npx vite build` directly (not `npm run build`) to skip a redundant `tsc` type-check in the image — Vite bundles the SDK's ESM output from `node_modules` directly
- `.dockerignore` excludes `node_modules`, `dist`, `.env`, `.git` — prevents host `node_modules` from overwriting Docker `npm ci` results
- **`IMAGE_REPOSITORY` (App-`.env`) steuert den Pull-Pfad.** Form: `<registry>/<owner>/<name>` ohne `-backend`/`-frontend`-Suffix und ohne `:tag` (mit dem mitgelieferten Workflow: `ghcr.io/<github-org lowercase>/<repo-name in Underscore-Form>`). Vor dem ersten Build auf die eigene Org setzen — der Default `ghcr.io/your-org/…` ist nur ein Platzhalter. `SERVICE_KEY` (App-Identität in efa-one) und `IMAGE_REPOSITORY` sind entkoppelt: ein Repo darf `imh_rw5` heißen, während die App in efa-one unter `efa_rw5` läuft — dann beim Deploy den `serviceKey` mitgeben.

## Architecture overview

See `docs/ARCHITECTURE.md` for the full auth flow, network topology, and design decisions.
For non-developer requirement intake, use `docs/BUSINESS_PROMPT_TEMPLATE.md`.

## Definition of Done (Cross-App Integrations)

A cross-app implementation is only done when all points below are true:
- All dependent service URLs are resolved via efa-one Registry (`service_key` -> `resolveService`)
- No hardcoded internal service host/port appears in source code
- Intake questions and answers are documented in the feature PR/notes
- Error path includes dependency-unavailable behavior (`status !== 'running'`) with user-facing handling
- Integration tests cover at least: successful resolve, missing service, and non-running service
- If endpoint discovery is required, tests also cover missing `openApiUrl` / missing capability contract as blocker path

## Berechtigungsobjekte

Der Kernel legt beim Anlegen der Kachel automatisch **genau ein** Berechtigungsobjekt an:

- `{app_key}.default` – Zugriff (Kachel sichtbar, App nutzbar)

Ein `{app_key}.admin` erzeugt der Kernel **nicht**. Alles darüber hinaus — auch ein
`{app_key}.admin`, falls die App eine Admin-Ebene braucht — registriert die App selbst über
`registerPermissions()` beim Start (siehe unten). `x-converge.default_permissions` in der
OpenAPI-Spec legt nichts an, sondern ist rein informativ.

Weitere granulare Berechtigungsobjekte, z. B. `{app_key}.can-export`, meldet die App ebenfalls über `registerPermissions()`.
Key-Schema: `{app-slug}.{permission}` – Wahl des Suffix ist frei.

### Dynamische Permission-Registrierung

Apps können eigene Berechtigungsobjekte beim Start automatisch bei efa-one registrieren.
Das ist nützlich, wenn die App neue Berechtigungsebenen einführt (z. B. `readonly`, `can-export`) –
diese erscheinen dann sofort in der efa-one-Rollenverwaltung, ohne dass die Kachel neu angelegt werden muss.

```ts
import { registerPermissions } from '@efa-one/sdk/backend/permissions';

// In startServer(), nach app.listen():
await registerPermissions('myapp', [
  { key: 'readonly',   displayName: 'MyApp – Nur Lesen', level: 1 },
  { key: 'can-export', displayName: 'MyApp – Export',    level: 2 },
]);
```

**Voraussetzung:** `CONVERGE_REGISTRY_URL` muss gesetzt sein und die App muss in der efa-one Service Registry registriert sein.

**Verhalten:**
- Neue Permissions werden angelegt, bestehende aktualisiert
- Von der App nicht mehr gemeldete Custom-Permissions werden automatisch entfernt
- Das built-in `.default`-Objekt bleibt immer erhalten — **jeder andere** Key, den die App nicht
  (mehr) meldet, wird entfernt. Ein `.admin` überlebt also nur, wenn die App ihn selbst registriert.
- Fehlgeschlagene Registrierung wird geloggt, blockiert aber nicht den App-Start (fire-and-forget mit Retry)

### Custom Permission Objects (User-erzeugt, zur Laufzeit)

Manche Apps brauchen Berechtigungsobjekte, die der App-Admin **selbst über die App-UI**
anlegen kann — z. B. mandanten-, projekt- oder objektspezifische Permissions wie
`myapp.project_alpha.read`. Solche Custom Permissions sind zur Buildzeit nicht
bekannt und können daher nicht über `registerPermissions()` mitkommen.

Pfad: die App ruft beim Anlegen/Löschen synchron `converge_access` auf.
Die Permission landet als reguläres `permission_object` in der Access-DB und
kann in der Access-UI sofort Rollen zugewiesen werden. Beim Live-Lookup
(`permissionClient`/`permissionCheck`) verhält sie sich identisch zu
Code-Permissions.

```ts
import { createCustomPermission, deleteCustomPermission } from '@efa-one/sdk/backend/customPermissions';

// Anlage via App-UI:
const { id } = await createCustomPermission({
  serviceKey: 'myapp',
  key: 'project_alpha.read',
  displayName: 'MyApp – Projekt Alpha lesen',
});
// id in App-DB referenzieren, damit ein späteres Delete möglich bleibt.

await deleteCustomPermission(id);
```

**Wann verwenden?**
- App-UI erzeugt Berechtigungen zur Laufzeit → `createCustomPermission`
- Permissions stehen im Code fest und ändern sich mit dem Deployment → weiterhin `registerPermissions()`
- Nicht beides für denselben Key — der Cleanup-Algorithmus von
  `registerPermissions()` würde die nicht-gemeldete Custom-Permission im
  nächsten Boot entfernen.

**Wichtig:**
- Create/Delete sind synchron — bei Fehler die UI-Aktion zurückrollen, sonst
  drift't App-DB gegen Access.
- Der `serviceKey` muss der eigene `SERVICE_KEY` sein.
- Doppel-Anlage eines bereits existierenden Keys ist idempotent: Access
  aktualisiert den `displayName` und gibt die existierende ID zurück.

### Permission-Check mit Audit-Hook (optional)

Statt `getUserPermissions()` (Bulk-Lookup) kann eine App den expliziten
Single-Check `checkPermission(convergeId, key)` aus `@efa-one/sdk/backend/permissionCheck.ts`
verwenden. Der Unterschied: wenn der angefragte Key in
`converge_access.permission_objects` nicht existiert, schreibt Access
eigenständig einen `permission.unknown_check`-Eintrag in `converge_audit`.
Damit wird Drift zwischen Code-Checks und konfigurierten Permissions
sichtbar, ohne dass die App selbst etwas zusätzlich loggen muss.

Aus User-Sicht verhält sich die API identisch — `granted=false` deckt sowohl
"User hat keine Berechtigung" als auch "Permission existiert nicht" ab.

```ts
import { checkPermission } from '@efa-one/sdk/backend/permissionCheck';

const granted = await checkPermission(req.user.convergeId, 'myapp.export');
if (!granted) return res.status(403).json({ error: 'Forbidden' });
```

Bestehende Apps müssen nicht migrieren — `permissionClient.getUserPermissions()`
bleibt vollumfänglich funktional und ist der schnellere Bulk-Pfad. Der
Check-Endpoint ist additiv und empfehlenswert für neue Apps, die Drift früh
sichtbar machen wollen.

### JWT-Payload

Der JWT trägt nur Identität (`sub`, `name`) plus i18n/Tenant — keine Permissions.
Permissions werden bei jedem Permission-Check live beim `converge_access`-Service
abgefragt.

```ts
// JWT-Payload (vereinfacht):
{ sub, name, email, language, tenant, iat, exp }
```

### Frontend-Checks

`useConvergeAuth()` lädt die Permissions automatisch beim Token-Exchange und
hält sie als `user.permissions[]` im State. Apps können sie direkt lesen — der
Hook kümmert sich um die Synchronisation.

```ts
import { isPlatformAdmin } from '@efa-one/sdk/frontend/platformAdmin';

const { user } = useConvergeAuth();

// Admin (efa-one-weit) ist eine Permission wie jede andere — `efa-all`.
// Nie direkt auf den String prüfen: bis Q1-2027 liefert der Kernel zusätzlich
// den Alt-Key `converge-admin` (ältere Kernel NUR diesen); `isPlatformAdmin`
// kennt beide.
const isAdmin = isPlatformAdmin(user?.permissions);

// App-spezifische Permission:
const canExport = user?.permissions?.includes('myapp.can-export') ?? false;
```

Für noch frischere Sichtbarkeits-Checks (z.B. nach einer Rollen-Änderung) kann
`fetchUserPermissions()` aus dem Hook direkt aufgerufen werden.

### Backend-Checks

```ts
import { requireAdminOrPermission, requirePermission, requireAdmin } from '../middleware/auth';

// Standard: Admin (efa-all) ODER eine der angegebenen App-Permissions:
router.delete('/:id', requireAdminOrPermission('myapp.admin'), handler);
router.get('/items', requireAdminOrPermission('myapp.read', 'myapp.admin'), handler);
// myapp.read / myapp.admin existieren nur, wenn die App sie per registerPermissions() meldet —
// sonst kommt hier ausschließlich efa-all durch.

// Reine App-Permission (ohne Admin-Bypass, selten):
router.get('/export', requirePermission('myapp.can-export'), handler);

// Nur efa-one-Admin:
router.post('/system', requireAdmin, handler);
```

Jede Middleware löst pro Request einen Live-Lookup beim `converge_access`-Service
aus. Das ist bewusst: Permission-Änderungen wirken sofort, kein 8h-Lag durch
JWT-Caching.

### Verhalten

| Situation | Ergebnis |
|---|---|
| User hat Rolle mit `app.default` | Kachel sichtbar, `app.default` ist im Live-Lookup-Result |
| User hat Rollen mit `app.default` + `app.admin` (von der App registriert) | Beide Keys werden zurückgegeben |
| User hat keine Rolle mit `app.*` | Kachel unsichtbar |
| User hat Permission `efa-all` (bis Q1-2027 auch Alt-Key `converge-admin`) | Sieht alle Kacheln; `requireAdmin` und alle `requireAdminOrPermission` lassen ihn durch |
| Kachel hat kein Berechtigungsobjekt (Altdaten) | Nur für Inhaber von `efa-all` sichtbar |

## efa-one IPC – Navigation

Die Template-`App.tsx` implementiert das korrekte zweistufige Navigationsprotokoll und
meldet jede innere Route samt Reiter und Filter per `notifyRouteChange` an den Kernel (sprechende URLs, siehe
„Sprechende URLs und Detailseiten"):

### CONVERGE_GO_BACK (zweistufig – NICHT direkt `sendAtStart` aufrufen)

```
1. App ist auf Unterseite  →  CONVERGE_GO_BACK empfangen  →  navigate('/')
2. App ist bereits auf '/'  →  CONVERGE_GO_BACK empfangen  →  sendAtStart()
```

`sendAtStart()` signalisiert efa-one, das Embedded-View zu schließen und zum Dashboard zurückzukehren.

> **Fehler vermeiden:** `CONVERGE_GO_BACK` mit direktem `sendAtStart()` oder `navigate('/')` + gleichzeitigem `sendAtStart()` zu beantworten schließt die App sofort beim ersten Klick auf den Zurück-Button, egal wo der User steht.

### CONVERGE_DECLARE_SETTINGS – nur für Admins senden

```ts
import { getParentOrigin } from '@efa-one/sdk/frontend/ipc';

// Nur senden wenn der User tatsächlich Zugriff auf Settings hat.
// targetOrigin IMMER getParentOrigin() (nie '*') – nicht an beliebige Embedder broadcasten.
if (isAdmin) {
  window.parent.postMessage({ type: 'CONVERGE_DECLARE_SETTINGS' }, getParentOrigin());
}
```

> **Sicherheitsregel für postMessage (plattformweit):** Auf der **Sende**-Seite
> nie `'*'` als targetOrigin – immer `getParentOrigin()` aus `@efa-one/sdk/frontend/ipc`.
> Auf der **Empfangs**-Seite jeden efa-one-Message-Handler zuerst mit
> `isFromPlatformParent(event)` gaten (`event.source === window.parent` und, ab SDK 1.23,
> `event.origin === window.location.origin`), sonst kann ein Sibling-iframe/`window.opener`
> oder eine fremde Seite, die die App über einen direkt erreichbaren Port einbettet,
> u. a. `CONVERGE_AUTH` fälschen (Session-Fixation). Der Kernel bettet Apps nur
> same-origin unter `/apps/<key>/` ein. Gegen bösartige *Top-Level*-Einbettung
> zusätzlich `frame-ancestors`-CSP/`X-Frame-Options` (nginx-Ebene).

Sonst erscheint das Zahnrad-Symbol in der efa-one-Kopfzeile für alle User – führt zum Navigationsirrtum wenn der User in `/settings` landet und sofort wieder weitergeleitet wird.

**Einstellungen nur über das Zahnrad.** Die Einstellungsseite erreicht man ausschließlich über das Zahnrad im efa-Header (`CONVERGE_OPEN_SETTINGS`). Kein Menüpunkt, Reiter oder Button „Einstellungen“ in der App selbst. Pflegt das Fachteam dort Werte, `CONVERGE_DECLARE_SETTINGS` auch an diese Berechtigung senden, nicht nur an Plattform-Admins.

### CONVERGE_DECLARE_APP_INFO – App-Info für das Kernel-Hilfe-Icon

Der Kernel-Header enthält ein Fragezeichen-Icon, das den Hilfe-Dialog mit **App-Name**, **aktueller Version** und der **Anleitung der App** öffnet. Damit die Info der eingebetteten App (statt des Kernel-Fallbacks) angezeigt wird, ruft die App beim Start **`registerAppInfo`** auf.

```ts
import { registerAppInfo } from '@efa-one/sdk/frontend/ipc';

// Anleitung aus dem Repo-Root ins Bundle (leer, wenn es keine Datei gibt).
const APP_HELP = import.meta.glob<string>('../../APPINFO*.md', { query: '?raw', import: 'default', eager: true });

// registerAppInfo re-deklariert bei JEDEM CONVERGE_AUTH und taggt die Info mit
// dem serviceKey, den der Kernel sendet. Rückgabe = Unsubscribe (Cleanup).
useEffect(() => registerAppInfo({
  appName: 'My App',
  version: __APP_VERSION__,
  help: APP_HELP,
}), []);
```

### Anleitung der App: `APPINFO.md` (Pflicht, ab Template 1.25.0 / SDK 2.1.0)

`APPINFO.md` im Repo-Root ist die **Bedienungsanleitung für die Anwender** der App. Der
Kernel zeigt sie im Hilfe-Dialog als Markdown, Anwender können sie dort als Textdatei
exportieren. Sie ist **nicht** die README: die README beschreibt das Repo für Entwickler
und Betreiber (Aufbau, APIs, Berechtigungsobjekte, Ausliefern), `APPINFO.md` erklärt,
wofür die App da ist und wie man sie bedient.

- **Dateien:** `APPINFO.md` ist Deutsch und die Vorgabe. Weitere Sprachen als
  `APPINFO.<sprache>.md` (`APPINFO.en.md`), wenn die App die Sprache anbietet (Intake
  Frage 9). Der Kernel zeigt die Sprache des Benutzers, sonst Deutsch.
- **Inhalt:** Wofür ist die App, erste Schritte, die Funktionen aus Sicht der Anwender,
  Einstellungen hinter dem Zahnrad (für Administratoren), häufige Fragen. Keine Technik,
  keine Pfade, keine Service-Keys, keine Entwicklerhinweise. Markdown ohne HTML (der
  Kernel rendert kein HTML), Bilder gehen nicht.
- **Pflege:** Jede Änderung, die Anwender sehen (neue Seite, neuer Button, geändertes
  Verhalten), zieht `APPINFO.md` im selben PR nach, wie die README.
- **Größe:** höchstens 64 KB je Sprache. Eine größere Sprache lässt das SDK mit einer Warnung in der Konsole weg.
- **Technik (liefert das Template):** `import.meta.glob` in `App.tsx` liest die Dateien
  beim Build ein, `server.fs.allow` in `frontend/vite.config.ts` gibt für `npm run dev` genau
  alle möglichen Namen dieser Dateien frei (auch später angelegte), und `frontend/Dockerfile` bzw. `Dockerfile.single` kopieren sie mit
  `COPY README.md APPINFO*.md ./` in den Build. Fehlt die Datei, bleibt der Dialog ohne
  Anleitung, der Build bricht nicht ab.

> **Warum nicht `sendDeclareAppInfo`?** Der alte Helper feuert **einmalig** beim Mount
> und trägt **keinen** `serviceKey`. Da alle Apps dieselbe Origin teilen und der Kernel
> den iframe wiederverwendet, kann der Kernel eine solche Deklaration nicht der aktuellen
> App zuordnen — nach einem App-Wechsel (oder Back/Forward/bfcache) blieb im Hilfe-Icon
> die **Version der vorher geöffneten App** stehen. `registerAppInfo` behebt das
> strukturell: es re-deklariert bei jedem `CONVERGE_AUTH` mit dem `serviceKey`, und der
> Kernel akzeptiert nur die zur aktuell geframten App passende. `sendDeclareAppInfo` ist
> **@deprecated** (der Kernel ignoriert seine serviceKey-lose Payload) — neue Apps nutzen
> ausschließlich `registerAppInfo`.

**Pflicht-Setup für die Versionskopplung an den GHCR-Tag:**

- `frontend/vite.config.ts` injiziert `__APP_VERSION__` aus `process.env.APP_VERSION` (Fallback: Git-Tag bzw. `dev`/`unknown`).
- `frontend/Dockerfile`: `ARG APP_VERSION=dev` + `ENV APP_VERSION=$APP_VERSION` vor dem Vite-Build.
- `docker-compose.yml` (frontend-Service): `build.args: { APP_VERSION: ${APP_VERSION:-dev} }`.
- Der Build (mitgelieferter Workflow oder eigener) reicht den Image-Tag als `APP_VERSION` durch.
- `frontend/src/vite-env.d.ts`: `declare const __APP_VERSION__: string;`.

Ohne `registerAppInfo`-Aufruf zeigt das Kernel-Icon weiterhin „efa-one" + Kernel-Version (kein Fehler, nur kein App-spezifischer Inhalt).

## Discovery-Vertrag

efa-one kennt eine neue App nicht, bevor sie im Kernel als Kachel angelegt ist. Statt das manuell zu tun, nutzt der Admin im Kernel den Button "Neue Apps suchen" (Einstellungen → Apps entdecken). Der Scanner:

1. Listet alle laufenden Container im `converge-net`-Netzwerk.
2. Filtert diejenigen heraus, die noch nicht als Tile/Service-Registry-Eintrag existieren.
3. Holt ihre OpenAPI-Spec über `GET /api/openapi.json` (Docker-DNS-intern).
4. Aus dem `x-converge`-Block baut er Tile + Default-Permissions + Service-Registry-Eintrag.

Damit das funktioniert, **muss** jede Template-App `/api/openapi.json` anbieten. Das Template liefert das bereits unter `backend/src/routes/openapi.ts` – beim Anpassen der App nur den `x-converge`-Block und die `paths`-Liste aktuell halten.

### x-converge-Block

```json
{
  "x-converge": {
    "service_key": "myapp",
    "display_name": "My App",
    "suggested_icon": "Package",
    "default_app_type": "internal",
    "default_permissions": [
      { "key": "readonly", "displayName": "Nur Lesen", "level": 1 }
    ]
  }
}
```

| Feld | Pflicht | Bedeutung |
|---|---|---|
| `service_key` | ja | Eindeutiger Schlüssel, Kleinbuchstaben + Unterstriche. Muss mit `SERVICE_KEY` der App übereinstimmen. |
| `display_name` | ja | Im Dashboard sichtbarer Titel der Kachel. |
| `suggested_icon` | nein | Lucide-Icon-Name. Fallback: `Package`. Admin kann beim Installieren überschreiben. |
| `default_app_type` | nein | `internal` (iframe, Default), `network` (neuer Tab, gleiche Infra), `external` (externes Weblink). |
| `default_permissions` | nein | Rein informativ: Liste der Permission-Objekte, die die App über `registerPermissions()` meldet. Der Kernel gibt sie beim Install nur im Response zurück und legt **nichts** an — angelegt wird beim App-Start über `registerPermissions()`. Synchron zu `backend/src/index.ts` halten. |

**Kachelbeschreibung = `info.description`.** Der Kernel übernimmt sie beim Installieren als
Text unter dem Namen auf der Kachel. Deshalb **ca. 3 Wörter, kein Satz, kein Punkt**:
„Mietrenditen ermitteln“, „Betriebskostenabrechnung“, „Schlüssel- und Zugangsverwaltung“.
Die ausführliche Beschreibung für den KI-Agenten gehört in `registerApiMetadata({ description })`.

### Spec aktuell halten

Beim Hinzufügen eigener Routen den `paths`-Block ergänzen (mindestens `summary` + Response-Codes). Damit:
- Der Kernel kann die Spec für Dokumentation / Testing einsehen.
- Der MCP-Agent kann die Endpoints als Tools nutzen (ergänzend zu `registerApiMetadata`).
- Andere Apps können per Service-Client gezielt API-Fähigkeiten abfragen.

## Erwartet / offen aus Kernel

Folgende Module sind auf der BACKLOG fürs `@efa-one/sdk`, aber noch nicht veröffentlicht (weil der Kernel die Gegenstelle noch nicht implementiert hat):

- `jobs` – Job-Registrierung beim zentralen Scheduler
- `eventBus` – Pub/Sub für App-zu-App-Events
- `configClient` – Zentrale Konfigurationsverteilung

Beim Nachziehen kommen sie als neue Subpfade ins `@efa-one/sdk` (`@efa-one/sdk/backend/jobs` etc.) und landen per `npm update` in bestehenden Apps.

> **Bereits implementiert** (also nicht mehr „offen"): `@efa-one/sdk/backend/permissionClient.ts`
> (Live-Lookup beim converge-access-Service, ersetzt JWT-Caching der Permissions —
> siehe BACKLOG-Eintrag „Cookie-Größe reduzieren ✅") und `@efa-one/sdk/backend/notifications.ts`.
