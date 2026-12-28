#!/usr/bin/env node
// ── KANONISCHE DATEI — nicht pro Repo editieren ──────────────────────────────
// Quelle: efaware/efa_meta `ci/templates/shared/scripts/check-licenses.mjs`, verteilt
// per `ci/sync-ci.sh --apply`.
//
// Lizenz-Gate: prüft die Lizenz jedes Produktionspakets gegen eine Allowlist. Quelle ist
// das Feld `license`, das npm aus der package.json jedes Pakets ins package-lock.json
// schreibt. Es wird nichts installiert und nichts nachgeladen. Nur Node-Standardbibliothek.
//
//   • Allowlist aus der Umgebung: LICENSE_ALLOW="MIT;ISC;…" (Pflicht).
//   • SPDX-Ausdrücke werden aufgelöst: `A OR B` braucht eine erlaubte Seite (wir wählen
//     sie), `A AND B` beide, `A WITH B` nur als ganzer Eintrag in der Allowlist. Steht
//     ein Ausdruck wörtlich in der Allowlist, gilt er auch.
//   • Fehlendes, unlesbares oder unbekanntes Lizenzfeld = rot. Es wird nie geraten.
//   • Einzelne Pakete nimmt .github/license-exceptions.txt aus, Version exakt gepinnt,
//     Begründung Pflicht: `duck@0.1.12  # LICENSE-Datei ist wörtlich BSD-2-Clause`
//   • Geprüft wird alles außer reinen Entwicklungspaketen, auch optionale Pakete aller
//     Plattformen. Lokal eingebundene Ordner (`file:vendor/x`) zählen mit, sobald ihre
//     package.json eine Lizenz außer UNLICENSED nennt.
//
// Aufruf:  node scripts/check-licenses.mjs [Schalter] [verzeichnis …]
//          Ohne Verzeichnis: ., backend, frontend, runner, template/backend,
//          template/frontend, soweit ihre package.json Abhängigkeiten nennt.
//   --omit-optional          optionale Pakete auslassen, wenn sie auch die Auslieferung
//                            nicht enthält (npm ci --omit=optional bzw. statischer Export)
//   --exclude-package <name> Paket in jeder Version auslassen, nur für reine Build-Daten;
//                            Begründung gehört als Kommentar an den Aufruf
// Exit 0 = alles erlaubt, 1 = Verstoß, 2 = Prüfung nicht möglich.

import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, realpathSync } from 'node:fs';
import { join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';

const PROJECT_DIRS = ['.', 'backend', 'frontend', 'runner', 'template/backend', 'template/frontend'];
const EXCEPTIONS_FILE = '.github/license-exceptions.txt';

// Pakete ohne Lizenzfeld, deren LICENSE-Datei am 28.12.2026 im npm-Paket gelesen wurde.
// Der Wert läuft danach ganz normal durch die Allowlist. Eine andere Version fällt durch
// und wird neu geprüft. Repo-eigene Fälle gehören in .github/license-exceptions.txt.
const LICENSE_FROM_FILE = {
  'buildcheck@0.0.7': 'MIT',
  'busboy@1.6.0': 'MIT',
  'cpu-features@0.0.10': 'MIT',
  'exif-parser@0.1.12': 'MIT',
  'khroma@2.1.0': 'MIT',
  'ssh2@1.17.0': 'MIT',
  'streamsearch@1.1.0': 'MIT',
};

/** Erfüllt der SPDX-Ausdruck die Allowlist? Unlesbares gilt als nicht erlaubt. */
export function isAllowed(expression, allow) {
  if (typeof expression !== 'string') return false;
  if (allow.has(expression.trim())) return true;
  const tokens = expression.match(/[()]|[^\s()]+/g) ?? [];
  let pos = 0;
  const isWord = (token) => token !== undefined && !/^([()]|AND|OR|WITH)$/i.test(token);
  const unreadable = () => new Error(`unlesbarer Ausdruck: ${expression}`);

  const parseAtom = () => {
    const token = tokens[pos++];
    if (token === '(') {
      const value = parseOr();
      if (tokens[pos++] !== ')') throw unreadable();
      return value;
    }
    if (!isWord(token)) throw unreadable();
    if (tokens[pos]?.toUpperCase() !== 'WITH') return allow.has(token);
    const exception = tokens[pos + 1];
    if (!isWord(exception)) throw unreadable();
    pos += 2;
    return allow.has(`${token} WITH ${exception}`);
  };
  // Beide Seiten immer lesen (kein Kurzschluss), sonst fiele ein kaputter Rest nicht auf.
  const parseAnd = () => {
    let value = parseAtom();
    while (tokens[pos]?.toUpperCase() === 'AND') { pos++; const right = parseAtom(); value = value && right; }
    return value;
  };
  const parseOr = () => {
    let value = parseAnd();
    while (tokens[pos]?.toUpperCase() === 'OR') { pos++; const right = parseAnd(); value = value || right; }
    return value;
  };

  try {
    const value = parseOr();
    return pos === tokens.length && value;
  } catch {
    return false;
  }
}

/** Zeilen `paket@x.y.z  # Begründung`. Jede andere Zeile ist ein Fehler. */
export function parseExceptions(text) {
  const exceptions = new Set();
  const errors = [];
  const pattern = /^\s*((?:@[a-z0-9][\w.-]*\/)?[a-z0-9][\w.-]*@\d+\.\d+\.\d+[0-9a-z.+-]*)\s+#\s*\S/i;
  for (const line of text.split(/\r?\n/)) {
    if (/^\s*(#|$)/.test(line)) continue;
    const match = pattern.exec(line);
    if (match) exceptions.add(match[1]);
    else errors.push(line);
  }
  return { exceptions, errors };
}

/** Produktionspakete eines Lockfiles (v2/v3) als { id, name, license, optional }. */
export function productionPackages(lock, { omitOptional = false } = {}) {
  const packages = new Map();
  for (const [path, meta] of Object.entries(lock.packages)) {
    const at = path.lastIndexOf('node_modules/');
    if (path === '' || meta.link || meta.dev) continue;
    // Ohne node_modules/ ist es ein Ordner des Repos: eigener Code oder eine Kopie von fremdem.
    if (at < 0 && (!meta.license || meta.license === 'UNLICENSED')) continue;
    if (omitOptional && (meta.optional || meta.devOptional)) continue;
    const name = meta.name ?? (at < 0 ? path : path.slice(at + 'node_modules/'.length));
    const id = `${name}@${meta.version}`;
    const license = meta.license ?? LICENSE_FROM_FILE[id];
    packages.set(`${id} ${license}`, { id, name, license, optional: Boolean(meta.optional) });
  }
  return [...packages.values()];
}

function fail(message) {
  console.error(`::error title=Lizenz-Gate::${message}`);
  process.exit(2);
}

function readJson(file) {
  try { return JSON.parse(readFileSync(file, 'utf8')); }
  catch (e) { return fail(`${file} nicht lesbar: ${e.message}`); }
}

const namesDependencies = (pkg) => ['dependencies', 'devDependencies', 'optionalDependencies', 'peerDependencies']
  .some((field) => Object.keys(pkg[field] ?? {}).length > 0);

function main(argv) {
  const dirs = [];
  const excluded = new Set();
  let omitOptional = false;
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--omit-optional') omitOptional = true;
    else if (argv[i] === '--exclude-package' && argv[i + 1]) excluded.add(argv[++i]);
    else if (argv[i].startsWith('-')) fail(`Unbekannter Schalter ${argv[i]}`);
    else dirs.push(argv[i]);
  }
  const allow = new Set((process.env.LICENSE_ALLOW ?? '').split(';').map((s) => s.trim()).filter(Boolean));
  if (allow.size === 0) fail('LICENSE_ALLOW ist leer, ohne Allowlist keine Prüfung.');

  if (dirs.length === 0) {
    // Abhängigkeiten ohne Lockfile gehören dazu: readJson bricht unten dann ab, statt den Ordner still auszulassen.
    dirs.push(...PROJECT_DIRS.filter((d) => existsSync(join(d, 'package.json'))
      && (existsSync(join(d, 'package-lock.json')) || namesDependencies(readJson(join(d, 'package.json'))))));
    if (dirs.length === 0) fail('Kein Verzeichnis mit package.json und package-lock.json gefunden.');
    reportUnchecked(dirs);
  }

  let bad = 0;
  let exceptions = new Set();
  if (existsSync(EXCEPTIONS_FILE)) {
    const parsed = parseExceptions(readFileSync(EXCEPTIONS_FILE, 'utf8'));
    exceptions = parsed.exceptions;
    for (const line of parsed.errors) {
      console.log(`::error file=${EXCEPTIONS_FILE}::Ungültige Zeile (erwartet: paket@x.y.z  # Begründung): ${line}`);
      bad++;
    }
  }

  const used = new Set();
  for (const dir of dirs) {
    const file = join(dir, 'package-lock.json');
    // npm zieht npm-shrinkwrap.json dem package-lock.json vor, geprüft würde also die falsche Datei.
    if (existsSync(join(dir, 'npm-shrinkwrap.json'))) fail(`${dir}: npm-shrinkwrap.json entfernen, geprüft wird nur package-lock.json.`);
    const lock = readJson(file);
    const pkg = readJson(join(dir, 'package.json'));
    if (!lock.packages) fail(`${file}: lockfileVersion ${lock.lockfileVersion} ohne "packages", mit aktuellem npm neu erzeugen.`);
    const packages = productionPackages(lock, { omitOptional }).filter((p) => !excluded.has(p.name));
    if (packages.length === 0 && Object.keys(pkg.dependencies ?? {}).some((name) => !excluded.has(name))) {
      console.log(`::error file=${file}::package.json nennt Abhängigkeiten, das Lockfile enthält keine (npm install ausführen)`);
      bad++;
    }
    const counts = new Map();
    const problems = [];
    for (const { id, license, optional } of packages) {
      if (exceptions.has(id)) { used.add(id); continue; }
      const label = typeof license === 'string' ? license : 'ohne Lizenzfeld';
      counts.set(label, (counts.get(label) ?? 0) + 1);
      if (!isAllowed(license, allow)) problems.push(`${id}: ${label}${optional ? ' (optional)' : ''}`);
    }
    const summary = [...counts].sort((a, b) => b[1] - a[1]).map(([name, n]) => `${name} ${n}`).join(', ');
    console.log(`${problems.length ? '✗' : '✓'} ${dir}: ${packages.length} Produktionspakete${summary ? ` (${summary})` : ''}`);
    for (const p of problems) console.log(`::error file=${file}::Lizenz nicht erlaubt — ${p}`);
    bad += problems.length;
  }
  for (const id of exceptions) if (!used.has(id)) console.log(`Hinweis: Ausnahme ${id} trifft kein Paket mehr, Zeile löschen.`);
  if (bad) {
    console.log(`\n${bad} Verstoß/Verstöße. Allowlist: LICENSE_ALLOW im Security-Gate, Einzelfälle: ${EXCEPTIONS_FILE}.`);
    return 1;
  }
  console.log('Lizenz-Gate: alles erlaubt.');
  return 0;
}

/** Eingecheckte Lockfiles außerhalb der geprüften Ordner nennen, damit keiner still durchrutscht. */
function reportUnchecked(dirs) {
  try {
    const checked = new Set(dirs.map((d) => normalize(join(d, 'package-lock.json'))));
    const files = execFileSync('git', ['ls-files', '-z', '--', 'package-lock.json', '**/package-lock.json'], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
    for (const f of files.split('\0')) {
      if (f && !checked.has(normalize(f))) console.log(`Hinweis: ${JSON.stringify(f)} wird nicht geprüft (Ordner als Argument angeben).`);
    }
  } catch { /* kein Git-Klon: nichts zu melden */ }
}

if (process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)) process.exit(main(process.argv.slice(2)));
