# Changelog

All notable changes to this template will be documented here.

## [Unreleased]

### Fixed

- **Apps bleiben nicht mehr im Ladekreis hängen, wenn der Kernel ihren Rahmen nachlädt** (z. B. nach der Sperrseite). `useConvergeAuth` fragt das Token über `subscribeConvergeAuth` aus dem SDK selbst an, statt nur auf den Push des Kernels zu warten, der vor dem Start von React ankommt. Kommt gar kein Token, erscheint nach 15 Sekunden eine Meldung. Bestehende Apps übernehmen `frontend/src/hooks/useConvergeAuth.ts` (ab `@efa-one/sdk` 1.18).

## [1.31.4] - 2026-12-30

### Changed

- **`security.yml` läuft unter Node 26** (bisher 24) und entspricht wieder dem zentralen Stand aus `ci/templates/shared/`. Bestehende Apps bekommen die Datei über `ci/sync-ci.sh --apply`.

## [1.31.3] - 2026-12-29

### Changed

- **`@efa-one/sdk` ^2.6.0** in Backend und Frontend (bisher ^2.5.0).

## [1.31.2] - 2026-12-28

### Changed

- **`@efa-one/sdk` ^2.5.0** in Backend und Frontend (bisher ^2.4.0).

## [1.31.1] - 2026-12-28

### Fixed

- **Das Backend kennt seine Version.** `docker-image.yml` reicht `APP_VERSION` auch an das Backend-Image durch (bisher nur an das Frontend), und `/health` meldet diesen Image-Tag statt `unknown`. Bestehende Apps übernehmen beides: die zwei `build-args`-Zeilen im Workflow und `backend/src/routes/health.ts`.

## [1.31.0] - 2026-12-28

### Changed

- **Neue Apps starten mit noch weniger Paketen.** `cors` ist raus, `backend/src/middleware/cors.ts` lässt dieselben Origins zu und beantwortet nur noch echte Preflights erlaubter Origins selbst. `CLAUDE.md` → „Abhängigkeiten“ nennt je Paket, das die efa-one-Apps ausgebaut haben, den Ersatz.

### Added

- **Testhelfer für Postgres und fremde Dienste** (`backend/test/helpers/pgDocker.ts`, `pgContainer.ts`, `pgGlobalSetup.ts`, `mockHttp.ts`) statt `@testcontainers/postgresql` und `msw`. Dazu `npm run test:integration` mit einem ersten Test des Schemas.
- **`backend/test/helpers/session.ts`** (`loginAs`) für Tests geschützter Routen mit bestimmten Rechten.
- **`frontend/src/lib/i18n.tsx`** für Apps mit mehreren Sprachen, statt `i18next`.
- **Gespeicherte Tabellenansichten liegen bei:** `backend/src/routes/viewPreferences.ts` und die Tabelle `view_preferences`.
- **`backend/src/middleware/errors.ts`:** Fehler aus Routen und Body-Parsern (zu groß, kaputtes JSON) kommen als JSON statt als HTML-Seite.
- Muster für tägliche Aufgaben ohne `node-cron` (`CLAUDE.md` → „Tägliche Aufgaben“).

### Fixed

- **`apiFetch`** meldete nach einer Antwort 204 (etwa beim Löschen) einen Fehler. Fehler sind jetzt `ApiError` mit `status`.
- **DATE-Spalten aus PostgreSQL** kommen als `JJJJ-MM-TT`. Vorher stand in der Antwort der API der Vortag.
- **`Dockerfile.single`** braucht `schema.sql` nicht mehr. Beide Dockerfiles kopieren `backend/src/locales`, falls vorhanden.

### Upgrade für bestehende Apps

`cors` ersetzen: `middleware/cors.ts` samt Test übernehmen, in `index.ts` den CORS-Block durch `app.use(corsFromEnv());` ersetzen, `cors` und `@types/cors` entfernen, Lockfile unter `linux/amd64` neu erzeugen und `efa.lockfileMax` senken. Die übrigen Bausteine sind freiwillig. Empfohlen: `middleware/errors.ts` als letzte Middleware einhängen, `api.ts` übernehmen und in `db.ts` den DATE-Parser setzen (vorher prüfen, ob Code `Date`-Objekte aus DATE-Spalten erwartet).

## [1.30.0] - 2026-12-28

### Changed

- **Rundere Ecken.** `--border-radius-sm|md|lg` = 8/12/16 px statt 6/8/12 px, dieselben Werte wie in efa chat. Zugleich gilt eine neue Zuordnung: `sm` für Bedienelemente (Buttons, Felder, Badges), `md` für Karten, Tabellen und Hinweise, `lg` für Dialoge, Menüs und Panels. Bisher standen Buttons und Felder auf `md`. Regel: `CLAUDE.md` → „Runde Ecken“.

### Removed

- `frontend/converge-tokens.css` lädt die Schrift Inter nicht mehr von `fonts.googleapis.com`. Die Vorlage bindet die Datei nicht ein; wer sie einbindet, bekam sonst eine Anfrage an Google.
- `frontend/.ds-entry.ts`, `.ds-sync-styles-input.css` und `.ds-sync-styles.css`: Reste eines früheren Design-Abgleichs, nichts nutzt sie.

### Upgrade für bestehende Apps

In `frontend/converge-tokens.css` und `frontend/src/index.css` `--border-radius-sm: 8px; --border-radius-md: 12px; --border-radius-lg: 16px;` setzen. Danach die eigenen Klassen durchgehen: Buttons und Felder mit `rounded-md` (oder `rounded`) auf `rounded-sm`, Karten mit `rounded-lg` auf `rounded-md`, eigene Menüs auf `rounded-lg`. Nur die Werte zu tauschen macht aus Feldern Pillen. `@efa-one/sdk` ≥ 2.5.0 ordnet auch `Popover`, `Combobox` und `DateTimeField` richtig zu. Freiwillig: Eine App, die ihre Werte behält, sieht aus wie vorher. In `converge-tokens.css` außerdem die Zeile mit `@import url('https://fonts.googleapis.com/…')` entfernen und die drei `.ds-*`-Dateien löschen.

## [1.29.1] - 2026-12-28

### Fixed

- **Startfehler werden wieder gemeldet.** Express 5 ruft den Callback von `app.listen` auch bei einem Fehler auf. Bei belegtem Port stand deshalb „Server started“ im Log, und der Prozess endete ohne Fehlermeldung mit Exit-Code 0. `src/index.ts` meldet den Fehler jetzt und endet mit Exit-Code 1.
- **`scripts/ts-register.cjs`** löst `./foo.js` auf `foo.ts` auf, wie `tsc` und tsx.

### Upgrade für bestehende Apps

Apps auf Express 5: den Block `if (err) { … }` am Anfang des `app.listen`-Callbacks in `backend/src/index.ts` übernehmen.

## [1.29.0] - 2026-12-28

### Changed

- **`@radix-ui/*` entfällt.** Dialog, Menü und Tooltip bringt das SDK ab 2.4.0 selbst mit. Aussehen und Verhalten bleiben.

### Upgrade für bestehende Apps

`@efa-one/sdk` auf ≥ 2.4.0 heben und die drei `@radix-ui/*`-Pakete aus `frontend/package.json` entfernen. Importiert die App selbst aus `@radix-ui`: Ersatz steht in der README des SDK unter „2.4.0“. Lockfile unter `linux/amd64` neu erzeugen.

## [1.28.0] - 2026-12-28

### Changed

- **Weniger Abhängigkeiten im Backend.** `multer`, `supertest`, `ts-node` und `tsconfig-paths` (samt `@types/*`) sind raus. `npm run dev` läuft über `node --watch` und `backend/scripts/ts-register.cjs` (übersetzt mit dem vorhandenen `typescript`, startet bei Änderungen neu; die Typen prüft `npm run typecheck`). Tests rufen die App über `backend/test/helpers/testRequest.ts` auf, Schreibweise wie `supertest`. Für Datei-Uploads steht ein Muster ohne Paket in `CLAUDE.md` → „Abhängigkeiten“.
- **`check-deps.mjs`:** Die vier Pakete gehören nicht mehr zur Grundausstattung. Apps, die eines davon weiter nutzen, brauchen dafür einen Eintrag in `efa.dependencyReasons`.
- **Installations-Skripte aus.** `backend/.npmrc` und `frontend/.npmrc` setzen `ignore-scripts=true`, die Dockerfiles kopieren die Datei mit. Damit gilt auch `min-release-age` beim Image-Bau.
- **GitHub Actions auf Commit-SHA festgelegt**, die Version steht als Kommentar dahinter.
- **Lizenz-Gate ohne `license-checker`.** `scripts/check-licenses.mjs` liest das Lockfile und installiert nichts. SPDX-Ausdrücke löst es auf, ein fehlendes Lizenzfeld ist rot.
- **`check-deps.mjs` prüft mehr:** ob jede direkte Abhängigkeit benutzt wird, ob neue Pakete aus der npm-Registry stammen und ob das Lockfile unter `efa.lockfileMax` bleibt.

### Upgrade für bestehende Apps

`backend/scripts/ts-register.cjs` und `backend/test/helpers/testRequest.ts` übernehmen, in den Tests `import request from 'supertest'` auf den Helfer umstellen, `dev`-Skript aus `backend/package.json` übernehmen und die vier Pakete entfernen, soweit unbenutzt. `.npmrc` und die `COPY`-Zeilen der Dockerfiles nachziehen. Vorher prüfen, ob ein natives Modul sein Installations-Skript braucht (z. B. `better-sqlite3`): dann im Dockerfile `npm rebuild <paket> --ignore-scripts=false`. Lockfile unter `linux/amd64` neu erzeugen. `scripts/check-licenses.mjs`, `scripts/check-deps.mjs` und `security.yml` zusammen übernehmen und in jeder `package.json` `efa.lockfileMax` setzen (Ist-Werte nennt `node scripts/check-deps.mjs`). Keine Kernel-Änderung.

## [1.27.1] - 2026-12-28

### Security

- **Das Plattform-Token geht beim Anmelden nur an den eigenen Pfad der App.** `useConvergeAuth` leitet die API-Basis aus der URL ab (`/apps/<serviceKey>/`, neue Funktion `ownApiBase`) statt aus dem `serviceKey` der Nachricht `CONVERGE_AUTH`. Ein falscher Wert schickte das Token sonst an das Backend einer anderen App. Ohne Gateway-Pfad in der URL gilt der `serviceKey` wie bisher.

### Upgrade für bestehende Apps

`frontend/src/hooks/useConvergeAuth.ts` übernehmen: `ownApiBase` ergänzen und ``const apiBase = ownApiBase(window.location.pathname) ?? (serviceKey ? `/apps/${serviceKey}` : '');``. Kein SDK-Bump, keine Kernel-Änderung.

## [1.27.0] - 2026-12-22

### Changed

- **Zurück und Aktualisieren landen auf derselben Ansicht.** `App.tsx` meldet dem Kernel Pfad und `location.search`; Reiter und Filter stehen über `useUrlState` (`@efa-one/sdk/frontend/urlState`, SDK ≥ 2.3.0) in der Adresse. Vorher öffnete das Aktualisieren des Browserfensters den ersten Reiter. Der Zurück-Button im efa-Header führt unverändert zur Übersicht und von dort zum Dashboard. Regel: `CLAUDE.md` → „Sprechende URLs und Detailseiten“.

### Upgrade für bestehende Apps

In `App.tsx` `const route = location.pathname + location.search; useEffect(() => { notifyRouteChange(route); }, [route]);`. `@efa-one/sdk` auf ≥ 2.3.0 heben und Reiter, Filter und Umschalter der Seiten von `useState` auf `useUrlState` umstellen. Keine Kernel-Änderung, keine Reihenfolge beim Ausrollen.

## [1.26.1] - 2026-12-21

### Changed

- **Regel geschärft:** Zugangsdaten fremder Dienste (API-Keys, Tokens, Passwörter) nie in die `.env`, sondern als verschlüsselte Einstellung der App hinter dem Zahnrad (`CLAUDE.md` → „Zugangsdaten fremder Dienste nie in die `.env`“). Anlass: eine App hatte ihr Token für die Hausverwaltungssoftware als Variable in der `.env`.

### Upgrade für bestehende Apps

`.env.example` nach API-Keys, Tokens und Passwörtern fremder Dienste durchsehen. Jede solche Variable wird eine Einstellung (verschlüsselt in der App-DB, Eingabe mit `SecretInput`, nur „gesetzt: Ja/Nein“ zurück) und fliegt aus `.env.example`. Ohne solche Variablen ist nichts zu tun.

## [1.26.0] - 2026-12-11

### Changed

- **Runde Ecken.** `--border-radius-sm|md|lg` = 6/8/12 px statt einheitlich 3 px (Badges und Tags, Buttons und Felder, Karten und Dialoge), wie im Public Gate und im Kernel (efa_kernel#251). In `frontend/converge-tokens.css`, `frontend/src/index.css` und den Design-Sync-Dateien.
- **Regeln geschärft:** `Alert` nie mit `dismissible={false}` (jede Meldung lässt sich schließen); Einstellungen nur über das Zahnrad im efa-Header, kein eigener Menüpunkt „Einstellungen“ in der App.

### Upgrade für bestehende Apps

In `frontend/converge-tokens.css` und `frontend/src/index.css` die drei Werte `--border-radius-sm: 6px; --border-radius-md: 8px; --border-radius-lg: 12px;` setzen. Nach `dismissible={false}` und nach Menüpunkten zur Einstellungsseite suchen und beides entfernen.

## [1.25.0] - 2026-12-08

### Added

- **Anleitung der App im Hilfe-Dialog.** Neue Dateien `APPINFO.md` (Deutsch) und `APPINFO.en.md` im Repo-Root: die Bedienungsanleitung für Anwender, nicht die README. `App.tsx` liest sie per `import.meta.glob` ein und übergibt sie an `registerAppInfo({ …, help })` (`@efa-one/sdk` ≥ 2.1.0). Der Kernel zeigt sie im Hilfe-Dialog in der Sprache des Benutzers und bietet sie als Textdatei zum Export an. `frontend/vite.config.ts` gibt die Dateien über `server.fs.allow` für `npm run dev` frei (nur sie, nicht das ganze Repo-Root), `frontend/Dockerfile` und `Dockerfile.single` kopieren die Dateien in den Build.

### Upgrade für bestehende Apps

`@efa-one/sdk` auf ≥ 2.1.0 heben. In `frontend/src/App.tsx` `const APP_HELP = import.meta.glob<string>('../../APPINFO*.md', { query: '?raw', import: 'default', eager: true });` ergänzen und `help: APP_HELP` an `registerAppInfo` übergeben. In `frontend/vite.config.ts` die Freigabe `server.fs.allow` aus der Vorlage übernehmen (Frontend-Ordner plus die `APPINFO*.md`-Dateien im Repo-Root). Rendert ein Test `App.tsx`, braucht `frontend/vitest.config.ts` `server: { fs: { allow: ['..'] } }`, sonst meldet Vitest „Denied ID …/APPINFO.md?raw“. Im Frontend-Dockerfile bzw. `Dockerfile.single` nach `COPY frontend/ ./frontend/` die Zeile `COPY README.md APPINFO*.md ./` einfügen. Dann `APPINFO.md` schreiben (Aufbau wie in der Vorlage). Ein älterer Kernel ignoriert die Anleitung, eine Reihenfolge beim Ausrollen gibt es nicht.

## [1.24.0] - 2026-12-08

### Changed

- **SQLite aus Node statt better-sqlite3.** `backend/src/dbSqlite.ts` nutzt das eingebaute `node:sqlite` (`DatabaseSync`). `better-sqlite3` und `@types/better-sqlite3` entfallen aus `backend/package.json`, `Dockerfile.single` installiert keine Build-Toolchain (`python3 make g++`) mehr. Grund: better-sqlite3 hat für Alpine keine fertigen Binärdateien und wird beim Bauen per node-gyp übersetzt, was Compiler und Netz (Node-Header von nodejs.org) braucht. Auf einer Kundeninstanz sind daran zwei Veröffentlichungen aus efa studio gescheitert. `scripts/check-deps.mjs` führt die beiden Pakete nicht mehr als Vorlagen-Bestand.

### Upgrade für bestehende Apps

Nur Apps im Single-Container-Stack (`DB_DRIVER=sqlite`). `backend/src/dbSqlite.ts` aus der Vorlage übernehmen, `npm uninstall better-sqlite3 @types/better-sqlite3` in `backend/`, in `Dockerfile.single` den Block mit `apk add --virtual .build-deps python3 make g++` auf `npm ci --omit=dev` (plus das Entfernen von npm) kürzen, aber nur, wenn die App kein anderes natives Modul hat (`argon2`, `sharp`, `bwip-js` brauchen die Toolchain weiter). Braucht Node ≥ 24 (Vorlage: 26). Die Datenbankdatei bleibt unverändert. Wer eigenen Code direkt gegen better-sqlite3 geschrieben hat: `db.pragma(x)` → `db.exec('PRAGMA x')`, `stmt.reader` → `stmt.columns().length > 0`, Zeilen kommen ohne Prototyp (`{ ...row }`), `info.changes` kann `bigint` sein, INTEGER-Werte über `Number.MAX_SAFE_INTEGER` wirft node:sqlite beim Lesen ab (als TEXT speichern).

**Erst umstellen, wenn die Instanz Kernel 1.6.5 oder neuer hat.** Vor jedem Update sichert der Kernel die Datenbank im laufenden App-Container. Bis 1.6.4 kann er das nur mit `sqlite3` oder `better-sqlite3`. Läuft dort eine Version ohne better-sqlite3, scheitert jedes weitere Update mit „Sicherung fehlgeschlagen: Cannot find module 'better-sqlite3'“ (Kundeninstanz, 11.12.2026). Dasselbe gilt für das nächtliche Instanz-Backup (`deploy/backup/backup-instance.sh` im Meta-Repo, Stand ab 11.12.2026).

## [1.23.0] - 2026-12-04

### Changed

- **Node 26 LTS.** Alle Base-Images (`backend/Dockerfile`, `frontend/Dockerfile`, `Dockerfile.single`) auf `node:26-alpine` (Digest-Pin), `@types/node` auf `^26`, `build-check.yml` auf `node-version: "26"`, in `.github/dependabot.yml` Sperren für Node 27 (`node`, `@types/node`); Lockfile unter `linux/amd64` neu erzeugt. Node 24 ist seit 20.10.2026 nur noch in Maintenance (Ende 30.04.2028), Node 26 ist Active LTS bis 20.10.2027 und wird bis 30.04.2029 gepflegt. npm bleibt 11.x, `min-release-age` in `.npmrc` gilt unverändert.

### Upgrade für bestehende Apps

In allen Dockerfiles `FROM node:24-alpine@sha256:…` durch `FROM node:26-alpine@sha256:0b8e30cad39525bc7475b098af04fae90f37a981945a51bc129288087ec9129f` ersetzen, in `.github/workflows/build-check.yml` (und ggf. `docker-image.yml`) `node-version` auf `26`, in `backend/package.json` `@types/node` auf `^26.6.11`, in `.github/dependabot.yml` die Sperren für `node`/`@types/node` von 25 auf 27 heben, dann das Lockfile unter `linux/amd64` neu erzeugen. Native Module (`better-sqlite3`, `argon2`, `sharp`) einmal unter Node 26 bauen: auf Alpine kompiliert `better-sqlite3` per node-gyp, dafür braucht das Image `python3 make g++` wie in `Dockerfile.single` (ohne sie verwirft `npm ci` die optionale Abhängigkeit still). Der `security.yml`-Job bleibt bis zur plattformweiten Umstellung auf 24 (zentral aus `ci/templates/shared/security.yml`).

## [1.22.0] - 2026-12-04

### Changed

- **React 19.** `frontend/package.json`: `react`/`react-dom` `^19.3.1`, `@types/react` `^19.3.3`, `@types/react-dom` `^19.3.0`. Code in der Vorlage brauchte keine Änderung (kein `ReactDOM.render`, kein `defaultProps`/`propTypes`, keine String-Refs, kein globaler `JSX`-Namespace). Die Plattform-Apps (kernel, ai, chat, studio, portal) laufen schon auf 19; der SDK-Peer bleibt `react >=18`.
- **Express 5.** `backend/package.json`: `express` `^5.3.0`, `@types/express` `^5.0.6`. Statische Auslieferung (`express.static`, `index: false`) und der SPA-Fallback per `app.use` funktionieren unverändert. Der `overrides`-Eintrag `qs: ^6.16.0` entfällt, weil express 5.3 selbst `qs ^6.16.0` verlangt (siehe `CLAUDE.md` → „`overrides`“).
- **lucide-react 1.x** (`^1.82.0`). Marken-Icons (Github, Linkedin, Slack …) gibt es in 1.x nicht mehr, Icons tragen standardmäßig `aria-hidden`.
- Lockfiles unter `linux/amd64` neu erzeugt.

### Upgrade für bestehende Apps

- **React 19:** `npm install react@^19.3.1 react-dom@^19.3.1` und `npm install -D @types/react@^19.3.3 @types/react-dom@^19.3.0`. Bei Typfehlern hilft `npx types-react-codemod preset-19 ./src`: `useRef()` braucht ein Argument (`useRef<T>(null)`), `JSX.Element` heißt `React.JSX.Element`. Zur Laufzeit entfallen `ReactDOM.render` (→ `createRoot`), `defaultProps` an Funktionskomponenten und `react-dom/test-utils` (`act` aus `react`).
- **Express 5:** `npm install express@^5.3.0` und `npm install -D @types/express@^5.0.6`, `overrides.qs` aus `backend/package.json` löschen. Dann prüfen: Wildcard-Routen `'*'` heißen jetzt `'/*splat'`, optionale Parameter `:x?` werden zu `{/:x}`; `req.body` ist `undefined`, wenn kein Body kam (nie `const { a } = req.body` ohne `?? {}` destrukturieren, sonst 500 statt 400); `req.query` ist nur lesbar; `res.status()` nimmt nur ganze Zahlen 100–999; `app.del`, `req.param()`, `res.redirect('back')` und `res.sendfile` sind entfernt. Codemod: `npx codemod@latest @expressjs/v5-migration-recipe`.
- **lucide-react:** `npm install lucide-react@^1.82.0`. Nur wer Marken-Icons nutzt, muss sie durch eigene SVGs ersetzen.

## [1.20.1] - 2026-12-03

### Changed

- **`cookie-parser` durch eigene Middleware ersetzt.** `backend/src/middleware/cookies.ts` (`readCookies`, nur Node-Standardbibliothek) füllt `req.cookies` mit derselben Semantik, auf die sich das SDK verlässt: bei doppeltem Namen gewinnt der erste, Prozent-Kodierung wird aufgelöst (kaputte bleibt roh), Anführungszeichen um Werte fallen weg. Das Ergebnis hat keinen Prototyp (`__proto__` ist ein gewöhnlicher Eintrag). Nicht übernommen: signierte (`s:`) und JSON-Cookies (`j:`); Werte sind immer Strings. `cookie-parser` und `@types/cookie-parser` sind aus `backend/package.json` entfernt, ebenso die Ausnahme in `efa.dependencyExceptions` und die Einträge in `TEMPLATE_BASELINE` von `scripts/check-deps.mjs`; Lockfile unter `linux/amd64` neu erzeugt.
- **Tests:** `unit/cookies.test.ts` (Parser und Middleware) und `routes/sessionCookie.test.ts` (Exchange setzt `app_session`, `requireAuth` findet es, erstes von zwei gleichnamigen Cookies gewinnt, altes Cookie auf `/` wird beim Exchange gelöscht). Per-Datei-Gate 100 % für `src/middleware/cookies.ts`.

### Upgrade für bestehende Apps

`backend/src/middleware/cookies.ts` übernehmen, in `src/index.ts` (und `test/helpers/testApp.ts`) `app.use(cookieParser())` durch `app.use(readCookies)` ersetzen, dann `npm uninstall cookie-parser @types/cookie-parser`. `req.cookies` hat keinen Prototyp mehr: statt `req.cookies.hasOwnProperty(x)` `Object.hasOwn(req.cookies, x)` oder `req.cookies[x]`. Nutzt die App `req.signedCookies` oder JSON-Cookies, bleibt sie vorerst bei `cookie-parser`; mit dem `scripts/check-deps.mjs` aus 1.20.1 braucht das Paket dann einen Eintrag in `efa.dependencyReasons` **und** in `efa.dependencyExceptions` (die Template-Baseline kennt es nicht mehr).

## [1.20.0] - 2026-12-03

### Added

- **Abhängigkeits-Regeln mit Gate (`scripts/check-deps.mjs`).** Für Coding-Agenten und Menschen gleich: (1) erst abwägen, ob ein Paket nötig ist oder bis zu etwa 100 Zeilen eigener Code reichen, und jede neue direkte Abhängigkeit in `package.json` → `efa.dependencyReasons` begründen; (2) keine zu neuen Pakete (mindestens 90 Tage auf npm, jede neu ins Lockfile kommende Version mindestens 7 Tage alt, auch transitiv); (3) keine ungewarteten (deprecated, GitHub-Repo archiviert, letztes Release älter als zwei Jahre). Ausnahmen begründet in `efa.dependencyExceptions`. Das Skript nutzt nur die Node-Standardbibliothek und läuft lokal (`node scripts/check-deps.mjs`, Teil von `scripts/ci-local.sh`) und im Security-Gate. Regeln: `CLAUDE.md` → „Abhängigkeiten“.
- **`backend/.npmrc` und `frontend/.npmrc` mit `min-release-age=7`.** npm ≥ 11.10 installiert keine Version, die jünger als 7 Tage ist; `@efa-one/*` ist ausgenommen. Die Dockerfiles kopieren die Datei nicht (`npm ci` folgt dem Lockfile).
- **`AGENTS.md`** verweist Codex und andere Agenten auf `CLAUDE.md`.

### Changed

- **`.github/workflows/security.yml` ist wieder die kanonische Fassung** aus dem Meta-Repo (ein Job `Security & License gate`, passend zum Ruleset `ruleset-app.json`), mit dem neuen Step „Abhängigkeits-Regeln“. Die alte Fassung mit fünf Jobs meldete den Required Check nicht.
- **Ausnahmen im Template selbst:** `cookie-parser` (letztes Release 10/2024), `ts-node` und `tsconfig-paths` (letztes Release 12/2023) verletzen die Wartungsregel und stehen begründet in `backend/package.json` → `efa.dependencyExceptions`, bis sie durch eigenen Code ersetzt sind.

## [1.19.1] - 2026-12-01

### Changed

- **`@efa-one/sdk` ^2.0.0 in Backend und Frontend (efa #402).** Das Scaffold zieht den Major mit Pflicht-`allowedCallers` und `jti`-Pflicht für Provenance-Tokens (Mindest-Kernel v1.1.0); Lockfiles unter `linux/amd64` neu erzeugt. Das Frontend ändert sich mit 2.0 nicht und zieht mit, damit beide Pakete auf derselben Linie stehen.
- **`backend/src/middleware/auth.ts` re-exportiert `ANY_SERVICE`, `KERNEL_CALLER` und `ProvenanceGuardOptions`.** Routen importieren die Aufrufer-Konstanten von dort statt direkt aus dem SDK; `sdkReexports.test.ts` prüft die erweiterte Export-Fläche, die Werte der Konstanten und dass ein Service-Guard ohne `allowedCallers` beim Aufbau wirft. Das Beispiel in `CLAUDE.md` → „Service-Aufrufe“ importiert entsprechend aus `../middleware/auth`.

## [1.19.0] - 2026-12-01

### Changed

- **Service-Guards mit Pflicht-`allowedCallers` (`@efa-one/sdk` 2.0, efa #402).** `CLAUDE.md` → „Service-Aufrufe“ und `docs/SECURITY.md` beschreiben die neue Form: `requireRegistryKey({ allowedCallers })`, `requireInternalOrAuth({ allowedCallers })`, `requireInternalOrAdminOrPermission({ allowedCallers }, ...keys)`, dazu `ANY_SERVICE` und `KERNEL_CALLER`. Ohne Liste wirft ein Guard beim Aufbau der Route; direkt als Middleware eingehängt antwortet er 500. Provenance-Tokens ohne `jti` lehnt das SDK ab (Kernel ≥ v1.1.0). Das Scaffold selbst hängt keinen dieser Guards ein und kompiliert mit 1.35 und 2.0; der Bump auf `^2.0.0` (Major, kommt nicht über `^1.x`) samt Lockfile folgt nach der Veröffentlichung, zusammen mit dem Re-Export von `ANY_SERVICE`, `KERNEL_CALLER` und `ProvenanceGuardOptions` in `backend/src/middleware/auth.ts` (diese Exporte gibt es erst ab 2.0).
- **`logAudit` ohne Token-Argument.** `CLAUDE.md` und `docs/ARCHITECTURE.md` zeigten `logAudit(…, req.cookies?.app_session)`; damit ging das Sitzungs-Cookie als Bearer an den Kernel, der es nie las. Das Muster ist jetzt `logAudit('entity.verb', { targetId, userId: req.user?.convergeId, ... })`; das SDK ignoriert das Argument ab 2.0.

## [1.18.0] - 2026-12-01

### Added

- **ESLint ab dem Scaffold (efa #143).** `backend/eslint.config.mjs` und `frontend/eslint.config.mjs` mit der Baseline der efa-one-Apps (`@eslint/js`, `typescript-eslint`, im Frontend `eslint-plugin-react-hooks`) und dem Pflicht-Block `no-restricted-syntax` gegen `toLocale*` auf Datumswerten. Neues Script `npm run lint` in beiden Paketen; der Schritt `npm run lint --if-present` im Build-Check prüft damit ab dem ersten Commit. Lockfiles unter `linux/amd64` neu erzeugt.

### Security

- **`/dev/token` nur bei ausdrücklich `ENVIRONMENT=development` (efa #402).** Vorher reichte jeder Wert außer `production`, also auch ein fehlender: Eine Instanz, deren `.env` kein `ENVIRONMENT` enthielt, stellte über `/dev/token` gültige Plattform-Tokens aus. `backend/src/index.ts` und der zweite Guard in `routes/dev.ts` verlangen jetzt `development` und zusätzlich `NODE_ENV` ungleich `production`; beide Dockerfiles setzen `NODE_ENV=production`, ein gebautes Image liefert `/dev/token` also nie, auch nicht mit einem alten `ENVIRONMENT=development` in der `.env` einer Bestandsinstanz. Das Frontend-nginx leitet `/dev/` nicht mehr ans Backend, sondern antwortet mit 404; lokal läuft `/dev/token` über den Vite-Proxy von `npm run dev`. `CLAUDE.md`, `docs/SECURITY.md`, `docs/OPERATIONS.md` und `docs/ARCHITECTURE.md` behaupteten, das Dockerfile setze `ENVIRONMENT=production`; das stimmte nicht und ist korrigiert.

## [1.17.1] - 2026-11-16

### Changed

- **`SecretInput` mit Auge (`@efa-one/sdk` 1.34).** `CLAUDE.md` → „API-Keys / Passwörter“ und die Komponententabelle: Das Feld deckt mit einem Auge nur die neue Eingabe auf, nie den gespeicherten Wert. Apps bauen kein eigenes Passwortfeld mit Auge mehr.

## [1.17.0] - 2026-11-16

### Added

- **Intake-Block „KI-Zugang“: KI über einen API-Key aus dem efa one Portal.** Neue Apps rufen KI über einen API-Key auf, den der Kunde im Portal unter KI → „API-Keys“ anlegt (Abo, Typ der KI, Modelle, Monatslimit). `CLAUDE.md` → „KI-Zugang über einen API-Key“ legt die Regeln fest: Einstellung `EFA_AI_KEY` auf der Einstellungsseite (verschlüsselt, `SecretInput`, nie in der `.env`), Basis-URL fest `https://ai.efaone.de/v1` (lokal über `EFA_AI_BASE_URL` überschreibbar), Modellauswahl aus `GET /v1/models` ohne Abfragen auf Modell-IDs, OpenAI-kompatible Aufrufe plus `/v1/ocr` und `/v1/web-search`, verständliche Fehlertexte für 401/402 (auch `overage_cap_reached`)/403. Der Verbrauch zählt als Zusatznutzung der Organisation. `docs/intake.md`, `docs/BUSINESS_PROMPT_TEMPLATE.md` und `README.md` ziehen mit.

### Changed

- **Bedingte Fragen OCR (§ 10) und Voice2Text (§ 12)** laufen über den KI-Zugang (`/v1/ocr`, `/v1/audio/transcriptions`) statt über `serviceClient.call('converge_ai', …)`. Wissens-Silos (§ 11) bleiben bei efa-ai der Instanz. Die Intake-DoD prüft `EFA_AI_KEY` statt `CONVERGE_AI_*`-Env-Vars.
- **Geheimnisfelder mit `SecretInput` (`@efa-one/sdk` 1.33).** `CLAUDE.md` → „API-Keys / Passwörter“: Ist ein Key oder Passwort gespeichert, zeigt das Feld eine feste Reihe Punkte; ohne gespeichertes Geheimnis bleibt es leer. Der Hinweis „leer lassen, um zu behalten“ entfällt.

## [1.16.0] - 2026-11-13

### Added

- **Formular- und Anzeige-Bausteine (`@efa-one/sdk` 1.32) in `CLAUDE.md`.** Die Komponententabelle nennt `FormField`, `Textarea`, `Select`, `Combobox`, `SearchInput`, `Checkbox`/`CheckboxGroup`, `RadioGroup`, `SegmentedControl`, `FileDropzone`, `useToast`, `Spinner`, `Progress`, `Card`, `Collapsible`, `Breadcrumb`, `Pagination`, `Popover`, `Avatar`, `CopyButton`, `Separator` und `Kbd` mit Einsatzregel.
- **`onUserDeleted` (`@efa-one/sdk` 1.31) in `CLAUDE.md`.** Jede App entfernt die Daten gelöschter Benutzer über die Tombstone-Liste des Kernels.

### Changed

- **`@efa-one/sdk` auf `^1.32.0`** (Backend vorher `^1.25.0`, Frontend `^1.21.0`), Lockfiles unter `linux/amd64` neu erzeugt. Damit greifen die bisher angekündigten Umstellungen:
  - `App.tsx` legt den `ToastProvider` neben den `TooltipProvider`; `useToast()` funktioniert in jeder Seite.
  - Der Plattform-Admin kommt aus `isPlatformAdmin()` statt aus der lokalen Liste `['efa-all', 'converge-admin']`.
  - `startServer()` ruft nach `initDb()` `onUserDeleted(deleteUserData)` auf. Der Handler in `backend/src/userDeletions.ts` löscht `app_users` der gelöschten Converge-IDs mit `IN ($1, …)`, das in PostgreSQL und SQLite läuft. `CLAUDE.md` zeigt das statt des bisherigen `= ANY($1)`-Beispiels, das unter SQLite nicht lief.
  - `LABEL one.efa.min-kernel` von `v1.1.0` auf `v1.4.0` (Backend- und Single-Dockerfile): erst ab Kernel v1.4.0 gibt es die Tombstone-Liste `/api/internal/user-deletions`.

- **Sprechende URLs sind Vorgabe (11.11.2026).** `App.tsx` nutzt `HashRouter` statt `BrowserRouter` und meldet jede innere Route per `notifyRouteChange` an den Kernel: der Link `#/app/<serviceKey>/<pfad>` ist teilbar, übersteht F5 und öffnet die App direkt auf der Seite. Geschäftsobjekte öffnen sich auf einer **Detailseite unter ihrer Nummer** (`/<kürzel>/<nummer>/`, Anlegen `/<kürzel>/neu/`) statt im `RecordDialog`; der Dialog bleibt für kleine Einträge ohne eigene Adresse. `CLAUDE.md` hat den neuen Abschnitt „Sprechende URLs und Detailseiten“ (Pfadregeln, Seite oder Dialog, UX-Vertrag, Gerüst), Frage 0 (b), die Intake-DoD und `docs/intake.md` verweisen darauf. Widget-Pfad einer Kachel ist damit `#/widget` (`docs/ARCHITECTURE.md`). Beispiel: Geschäftspartner unter `/bp/0000010100/`.

- **`.env.example` auf Produktionswerte (efa #290).** `ENVIRONMENT=production` (kein erreichbares `/dev/token` nach `cp .env.example .env`), `COOKIE_SECURE=true`, `CORS_ORIGINS` dokumentiert; die Dev-Werte stehen als Kommentar daneben. Neu: `APP_SESSION_SECRET_STRICT=true` (zu kurzes Secret bricht den Start ab) und der optionale `APP_SESSION_COOKIE_PATH`. `CLAUDE.md` und `docs/SECURITY.md` beschreiben Exchange-Vorfilter, Cookie-Pfad `/apps/<key>/`, `allowedCallers` und die Secret-Prüfung aus `@efa-one/sdk` 1.23. Der Test-Secret in `authExchange.test.ts` hat jetzt 32+ Byte.

- **Oberste Berechtigung heißt `efa-all` (vormals `converge-admin`, efa #343, efaware/efa_kernel#98).** `App.tsx` blendet das Einstellungs-Zahnrad und die Route `/settings` für Inhaber von `efa-all` **oder** dem Alt-Key `converge-admin` ein — der Kernel liefert Apps bis Q1-2027 beide, ein Kernel vor v1.1.0 nur den Alt-Key. `requireAdmin`/`requireAdminOrPermission` aus dem SDK akzeptieren beide Keys ebenfalls. `CLAUDE.md`, `docs/ARCHITECTURE.md` und `docs/SECURITY.md` beschreiben `efa-all` und empfehlen `isPlatformAdmin()` aus `@efa-one/sdk/backend` bzw. `/frontend` statt eines String-Vergleichs. Sobald das Scaffold auf eine SDK-Version mit `isPlatformAdmin` zeigt, ersetzt der Helper die lokale Liste in `App.tsx`.

## [1.15.0] - 2026-10-19

### Added

- **Intake-Frage 0 „Werkzeug oder Verwaltung?“** — kommt vor allen anderen Fragen und muss vom User ausdrücklich beantwortet werden. Hintergrund: Nicht-Entwickler beschreiben, was eine App *tun* soll, fast nie, was sie sich *merken* soll; Claude baute dann Formulare ohne Übersicht und ohne Speicherung, auch dort, wo später nachvollzogen werden muss, was passiert ist (z. B. im ERP angelegte Aufgaben). `CLAUDE.md` erklärt die drei Grundformen (Werkzeug / Verwaltung / Werkzeug mit Verlauf) in Alltagssprache, nennt Warnzeichen, wann ein Werkzeug nicht reicht, und legt fest, was pro Antwort gebaut wird. `docs/intake.md` und `docs/BUSINESS_PROMPT_TEMPLATE.md` haben den passenden Abschnitt.

## [1.14.0] - 2026-10-19

### Changed

- **CI/CD ist für App-Bauer optional, nicht Pflicht.** README und `CLAUDE.md` erklären jetzt, dass efa one zum Installieren nur Container-Images in einer lesbaren Registry braucht. Der Build-Workflow `docker-image.yml` ist der einfachste Weg dorthin; `build-check.yml`, `security.yml`, `image-scan.yml`, Dependabot und Auto-merge sind der interne efa-one-Standard und für alle anderen eine Empfehlung. Neue Regel in `CLAUDE.md`: Agenten richten keine CI/CD ein, solange der User nicht ausdrücklich danach fragt.
- **README: neuer Abschnitt „Ausliefern"** — Images bauen, Installation über die Deployer-Kachel, Cosign-Signatur nur für die Kennzeichnung „Zertifizierte App" nötig.

### Fixed

- **`.env.example` beschrieb das abgeschaffte Shared-Secret-Modell.** `REGISTRY_API_KEY` durch die per-App-Identität `SERVICE_AUTH_KEY` ersetzt (die das SDK seit 2026-08 ausschließlich liest); Verweise auf `system/converge-kernel/scripts/deploy.sh` und `generate-jwt-keys.sh` entfernt, beides existiert nicht mehr — die Werte schreibt der Deployer. Hinweis auf den `# @pflicht`-Marker ergänzt.
- **Image-Default zeigte auf `ghcr.io/d-w-it-consulting/template_app`.** Jetzt neutraler Platzhalter `ghcr.io/your-org/template_app` in `.env.example` und beiden Compose-Dateien.
- **Naming-Beispiele mit `converge_`-Präfix** auf `efa_` umgestellt; `converge_` tragen nur noch Bestands-Apps.

## [1.5.0] - 2026-05-12

### Fixed

- **`docs/SECURITY.md` und `docs/ARCHITECTURE.md` beschrieben das alte JWT-`roles[]`-Permission-Modell.** Beide Dateien erklärten Permissions als optionales `roles?: string[]`-Feld im JWT bzw. im `app_session`-Cookie, mit `req.user.roles` / `user.roles` als Lese-Pfad und einem separaten `role === 'admin'`-Bypass für Converge-Admins. Dieser Stand existiert seit Version 1.2.0 nicht mehr (`template-core/permissionClient.ts` macht Live-Lookups gegen `converge_access`, `useConvergeAuth` füllt `user.permissions[]` aus `GET /api/auth/permissions`, `converge-admin` ist eine reguläre Permission ohne Sonderfeld). Beide Dateien wurden auf das aktuelle Modell umgeschrieben und beim Versuch eines frischen Claude-Code-Agenten, die App nur auf Basis dieser Doku zu bauen, kam genau dieser Drift als Fehler heraus. Beide Dateien enthalten jetzt zusätzlich einen expliziten „Anti-patterns"-Abschnitt mit den nicht-mehr-existenten Feldern.

- **`docs/ARCHITECTURE.md` „Shadow User Pattern" beschrieb App-managed Rollen.** Behauptungen wie „Converge role seeds the app role" und „Role management (admin ↔ user) is the app's responsibility" stammen aus 1.0.0 und sind seit der Auslagerung an `converge_zbv` (Identität + Rollen) und `converge_access` (Permission-Objekte) falsch. Abschnitt umgeschrieben: `app_users` ist ein Schatten-Eintrag für FK-Zwecke, keine `role`-Spalte mehr.

- **`backend/src/routes/dev.ts` signierte das Dev-Token mit Feldern aus dem alten Modell.** Der Mock-Payload enthielt `permissions: ['converge-admin']` (Relikt: JWT trägt keine Permissions mehr — `permissionClient.getUserPermissions()` liefert sie live aus `converge_access`) und ihm fehlte das Pflichtfeld `name` (aktuelles `JwtPayload` verlangt `name: string`). Der pg-Driver akzeptierte `undefined` als `NULL`, sodass der Exchange durchlief, aber jede UI, die `user.name` rendert, zeigte im Dev-Mode `undefined`. Payload jetzt auf das aktuelle Schema reduziert (`sub`, `name`, `email`, `tenant`); Kommentar erklärt zusätzlich, dass im Single-App-Dev ohne Converge-Stack permission-geprüfte Routen 503 zurückgeben, weil `converge_access` nicht erreichbar ist. `docs/OPERATIONS.md` entsprechend von „mock admin JWT" auf „mock identity JWT" korrigiert.

## [1.4.0] - 2026-05-11

### Fixed

- **`docker-compose.yml` ohne `image:`-Block** – Frontend- und Backend-Service hatten nur `build:`. Beim Deployment via Deployer fehlte damit der GHCR-Pull-Pfad, und der Tag-getriggerte CI-Build (`.github/workflows/docker-image.yml`) erzeugte zwar Images auf GHCR, aber Compose kannte deren Namen nicht. Folge: aus dem Template gescaffolte Apps waren ohne Hand-Edit nicht deployment-fähig.

### Added

- **`IMAGE_REPOSITORY` als App-`.env`-Variable** – Frontend und Backend nutzen jetzt `image: ${IMAGE_REPOSITORY:-ghcr.io/d-w-it-consulting/template_app}-{backend|frontend}:${IMAGE_TAG:-latest}`. Die GHCR-Org gehört in den seltensten Fällen `d-w-it-consulting` (System-Apps), sondern meist dem Partner/Kunden — `IMAGE_REPOSITORY` entkoppelt deshalb den Image-Pfad von `SERVICE_KEY` (App-Identität in Converge) und entspricht 1:1 dem CI-Output `ghcr.io/${{ github.repository }}`. Anpassung pro App vor dem ersten Tag-Push.

## [1.3.0] - 2026-04-14

### Fixed

- **Routing hardening for shared `converge-net`** - `frontend/nginx.conf` no longer proxies to generic `http://backend:3001`. The template now uses an explicit upstream host (`template-backend`) to avoid cross-app DNS collisions.

### Added

- **Backend alias contract in compose** - `docker-compose.yml` now defines a dedicated `converge-net` alias for backend traffic (`template-backend`).
- **Routing documentation for template copies** - `CLAUDE.md`, `docs/ARCHITECTURE.md`, and `docs/OPERATIONS.md` now document the required gateway -> frontend -> backend routing chain and the mandatory post-copy alias checks.

## [1.2.0] – 2026-04-07

### Fixed

- **`apiFetch` bricht FormData-Uploads** – `Content-Type: application/json` wird nicht mehr gesetzt wenn `body` eine `FormData`-Instanz ist. Der Browser setzt nun korrekt `multipart/form-data` mit Boundary.
- **CLAUDE.md nutzt `roles` statt `permissions`** – Alle Code-Beispiele und Erklaerungen verwenden jetzt `permissions`, passend zu `SessionPayload.permissions`, `AppUser.permissions` und den tatsaechlichen Typen.

### Added

- **Header-Theme-Farben** – `ConvergeThemeColors` enthält jetzt optionale Felder `headerBg`, `headerText`, `headerButtonHover`. `useConvergeAuth` setzt diese als CSS-Variablen `--color-header-bg`, `--color-header-text`, `--color-header-button-hover` mit Fallbacks. Defaults in `index.css` ergaenzt.
- **File-Upload-Boilerplate** – `store.ts` mit Upload-Verzeichnis-Management, auskommentiertes Multer-Beispiel in `index.ts`, `multer` + `@types/multer` als Dependencies. Alles opt-in per Einkommentieren.

---

## [1.1.0] – 2026-03-29

### Fixed

- **Backend `requireAdminOrPermission`** added to `backend/src/middleware/auth.ts`.
  `requirePermission` only checks `roles[]`; Converge admins have `role === 'admin'` with an empty `roles[]` and were blocked with 403 on all admin routes. The new helper runs `requireAuth` first (to populate `req.user`), then passes if `role === 'admin'` OR `roles.includes(permission)`. Use this instead of `requirePermission` for any admin-gated route.

- **Two-step back navigation** in `frontend/src/App.tsx`.
  `CONVERGE_GO_BACK` previously always called `navigate('/')`. When the user was already on `/`, pressing the Converge back button was a no-op — there was no way to return to the dashboard. Fixed: if `location.pathname === '/'`, call `sendAtStart()` (signals Converge to close the embedded view); otherwise `navigate('/')`.

- **`CONVERGE_DECLARE_SETTINGS` gated on admin status** in `frontend/src/App.tsx`.
  The settings gear icon in the Converge header was shown to all users. Non-admins who clicked it would navigate to `/settings` and be silently redirected back to `/`. Fixed: the message is only sent after auth resolves and `isAdmin` is true.

### Added

- `CLAUDE.md` and `docs/ARCHITECTURE.md` extended with explicit pitfall warnings and correct code patterns for all three fixes above.

---

## [1.0.0] – 2026-03-25

Initial release.

### Included
- `template-core/auth.ts` – JWT validation middleware, token exchange endpoint, session cookie management
- `template-core/health.ts` – `/health` and `/health/ready` endpoints
- `template-core/audit.ts` – fire-and-forget audit client
- `template-core/DevHeader.tsx` – dev-mode header with iframe detection
- Backend: app_users table, auto-provisioning, role management API
- Frontend: `useConvergeAuth` hook, postMessage + dev-mode auth flow
- Docker: converge-net / app-internal network topology, expose-only services
- Token exchange pattern: Converge JWT → httpOnly `app_session` cookie
