#!/usr/bin/env node
// ── KANONISCHE DATEI — nicht pro Repo editieren ──────────────────────────────
// Quelle: efaware/efa_meta `ci/templates/shared/scripts/check-deps.mjs`, verteilt per
// `ci/sync-ci.sh --apply`.
//
// Dependency-Gate der efa-one-Repos. Läuft in CI (security.yml) und lokal
// (scripts/ci-local.sh). Prüft die npm-Abhängigkeiten jedes Paketordners gegen die
// Regeln aus CLAUDE.md → „Abhängigkeiten“:
//
//   1. Begründung  Jede direkte Abhängigkeit, die nicht schon das Template mitbringt,
//                  steht mit Begründung in package.json → efa.dependencyReasons.
//   2. Nicht zu neu  Das Paket gibt es seit mindestens MIN_PACKAGE_AGE_DAYS Tagen. Jede
//                  Paketversion, die gegenüber --base neu ins Lockfile kommt (direkt oder
//                  transitiv), ist mindestens MIN_VERSION_AGE_DAYS Tage alt und stammt aus
//                  der npm-Registry (Version und Prüfsumme stimmen mit ihr überein).
//   3. Gewartet    Letzte Version höchstens MAX_DAYS_SINCE_RELEASE Tage alt, Version
//                  nicht als deprecated markiert, GitHub-Repo nicht archiviert.
//   4. Benutzt     Jede direkte Abhängigkeit wird im Paketordner verwendet: Import,
//                  Eintrag in einer Konfigurationsdatei, Befehl in einem npm-Skript,
//                  Pflicht-Peer eines benutzten Pakets oder Typen zu einem benutzten
//                  Paket (@types/…). Was das Skript nicht erkennen kann, steht mit
//                  Begründung in package.json → efa.dependencyUsage.
//   5. Obergrenze  package.json → efa.lockfileMax = { "total": n, "production": m }
//                  deckelt die Einträge im Lockfile. Mehr = rot, bis jemand die Zahl im
//                  selben PR bewusst anhebt. Etwas weniger = Hinweis zum Nachziehen, mehr
//                  als MAX_LOCKFILE_SLACK Luft = rot, die Grenze wirkte sonst nicht mehr.
//
// Ausnahmen von 2 und 3 stehen begründet (ab 20 Zeichen) in package.json →
// efa.dependencyExceptions. Schlüssel ist `name` oder `name@version`; für Versionsalter und
// Herkunft gilt nur `name@version`: Gerade ein Paket, das wir trotz Stillstand behalten,
// ist ein Ziel für Übernahmen, seine nächste Version soll nicht mit durchgehen. Eigene
// Pakete (@efa-one/*) sind von den Altersregeln ausgenommen.
//
// Bewusst ohne eigene Abhängigkeiten: nur Node-Standardbibliothek (Node ≥ 20).
//
// Aufruf:  node scripts/check-deps.mjs [--base <git-ref>] [verzeichnis …]
//          Verzeichnisse: Default ., backend, frontend, runner, template/backend,
//                  template/frontend, soweit ihre package.json Abhängigkeiten nennt.
//          --base: Lockfile-Stand, gegen den „neu“ bestimmt wird (CI: HEAD^1).
//                  Ohne --base wird origin/main versucht. `--base none` oder kein
//                  Vergleichsstand: kein Versionsalter, der Rest wird geprüft (Wochenlauf).
// Umgebung: DEPS_SKIP_AGE=true  Altersregeln für Versionen aus (Dependabot-PRs:
//                               dessen Cooldown greift schon, Sicherheitsupdates
//                               sollen sofort durch)
//           GITHUB_TOKEN/GH_TOKEN  für die Archiv-Prüfung (ohne: 60 Abfragen/Stunde)
//           NPM_REGISTRY        Default https://registry.npmjs.org
// Exit 0 = alles erfüllt, 1 = Verstoß, 2 = Prüfung nicht möglich.

import { readFileSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { basename, join, normalize } from 'node:path';

const MIN_VERSION_AGE_DAYS = 7;      // = Dependabot-Cooldown und .npmrc min-release-age
const MIN_PACKAGE_AGE_DAYS = 90;     // ganz neue Pakete: keine Historie, Typosquat-Risiko
const MAX_DAYS_SINCE_RELEASE = 730;  // zwei Jahre ohne Release = nicht mehr gewartet
const MIN_REASON_LENGTH = 20;

// Ab dieser Lücke zwischen Obergrenze und Ist kommt der Hinweis zum Nachziehen. Darunter
// bleibt es still, damit nicht jedes Update die Zahl anfasst.
const LOCKFILE_SLACK = 5;
const MAX_LOCKFILE_SLACK = 50;

const OWN_SCOPES = ['@efa-one/'];

const PROJECT_DIRS = ['.', 'backend', 'frontend', 'runner', 'template/backend', 'template/frontend'];

// Was das Template selbst mitbringt. Diese Pakete brauchen keine Begründung,
// die übrigen Regeln gelten für sie trotzdem. Beim Ändern des Templates mitziehen.
const TEMPLATE_BASELINE = new Set([
  // backend
  '@efa-one/sdk', 'cors', 'express', 'jsonwebtoken', 'pg',
  '@eslint/js', '@types/cors', '@types/express', '@types/jsonwebtoken', '@types/node', '@types/pg',
  '@vitest/coverage-v8', 'eslint', 'typescript', 'typescript-eslint', 'vitest',
  // frontend
  'lucide-react', 'react', 'react-dom', 'react-router-dom', '@tailwindcss/postcss',
  '@testing-library/dom', '@testing-library/react', '@types/react', '@types/react-dom',
  '@vitejs/plugin-react', 'eslint-plugin-react-hooks', 'happy-dom', 'postcss', 'tailwindcss',
  'vite',
]);

const DAY = 86_400_000;
const REGISTRY = (process.env.NPM_REGISTRY || 'https://registry.npmjs.org').replace(/\/$/, '');
const SKIP_AGE = process.env.DEPS_SKIP_AGE === 'true';
const now = Date.now();

// ── Argumente ────────────────────────────────────────────────────────────────
const args = process.argv.slice(2);
let base = null;
let baseExplicit = false;
const dirs = [];
for (let i = 0; i < args.length; i++) {
  if (args[i] === '--base') { base = args[++i]; baseExplicit = true; if (base === 'none') base = null; }
  else if (args[i] === '-h' || args[i] === '--help') {
    console.log('node scripts/check-deps.mjs [--base <git-ref>] [verzeichnis …]'); process.exit(0);
  } else dirs.push(args[i]);
}
if (baseExplicit && base === '') base = undefined;
if (base === undefined) { console.error('--base braucht einen Git-Stand oder none.'); process.exit(2); }
if (dirs.length === 0) {
  // Abhängigkeiten ohne Lockfile gehören dazu und sind unten rot, statt still zu fehlen.
  const namesDependencies = (pkg) => ['dependencies', 'devDependencies', 'optionalDependencies', 'peerDependencies']
    .some((field) => Object.keys(pkg[field] || {}).length > 0);
  dirs.push(...PROJECT_DIRS.filter((d) => existsSync(join(d, 'package.json'))
    && (existsSync(join(d, 'package-lock.json')) || namesDependencies(JSON.parse(readFileSync(join(d, 'package.json'), 'utf8'))))));
  if (dirs.length === 0) { console.error('Kein Verzeichnis mit package.json und package-lock.json gefunden.'); process.exit(2); }
  for (const f of listFiles('.')) {
    if (basename(f) === 'package-lock.json' && !dirs.some((d) => normalize(join(d, 'package-lock.json')) === normalize(f))) {
      console.log(`Hinweis: ${JSON.stringify(f)} wird nicht geprüft (Ordner als Argument angeben).`);
    }
  }
}

if (!baseExplicit) {
  try { execFileSync('git', ['rev-parse', '--verify', '-q', 'origin/main'], { stdio: 'ignore' }); base = 'origin/main'; }
  catch { base = null; }
}

// ── Registry und GitHub ──────────────────────────────────────────────────────
const packuments = new Map();
async function packument(name) {
  if (!packuments.has(name)) {
    packuments.set(name, (async () => {
      const url = `${REGISTRY}/${encodeURIComponent(name)}`;
      for (let attempt = 1; ; attempt++) {
        try {
          const res = await fetch(url, { headers: { accept: 'application/json' } });
          if (res.status === 404) return null;
          if (!res.ok) throw new Error(`HTTP ${res.status}`);
          return await res.json();
        } catch (e) {
          if (attempt >= 3) throw new Error(`Registry-Abfrage für ${name} fehlgeschlagen: ${e.message}`);
          await new Promise((r) => setTimeout(r, 1000 * attempt));
        }
      }
    })());
  }
  return packuments.get(name);
}

let githubWarned = false;
async function githubArchived(repoUrl) {
  const m = /github\.com[/:]([^/]+)\/([^/#?]+?)(?:\.git)?(?:[/#?].*)?$/.exec(repoUrl || '');
  if (!m) return null;
  const headers = { accept: 'application/vnd.github+json', 'user-agent': 'efa-check-deps' };
  const token = process.env.GITHUB_TOKEN || process.env.GH_TOKEN;
  if (token) headers.authorization = `Bearer ${token}`;
  try {
    const res = await fetch(`https://api.github.com/repos/${m[1]}/${m[2]}`, { headers });
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return (await res.json()).archived === true;
  } catch (e) {
    if (!githubWarned) { console.log(`  ! Archiv-Prüfung auf GitHub nicht möglich (${e.message}), übersprungen`); githubWarned = true; }
    return null;
  }
}

async function pool(items, size, fn) {
  const queue = [...items];
  await Promise.all(Array.from({ length: Math.min(size, queue.length) }, async () => {
    while (queue.length) await fn(queue.shift());
  }));
}

// ── Hilfen ───────────────────────────────────────────────────────────────────
const isOwn = (name) => OWN_SCOPES.some((s) => name.startsWith(s));
const days = (iso) => Math.floor((now - Date.parse(iso)) / DAY);

function lockEntries(lock) {
  // lockfileVersion 2/3: packages["node_modules/a/node_modules/b"] = { version, … }
  const out = new Map();
  for (const [key, meta] of Object.entries(lock.packages || {})) {
    // Ohne node_modules/ ist es ein per file: eingebundener Ordner des Repos, nichts aus der Registry.
    if (!key.includes('node_modules/') || meta.link || !meta.version) continue;
    const name = meta.name || key.slice(key.lastIndexOf('node_modules/') + 'node_modules/'.length);
    // Prüfsumme im Schlüssel: Dieselbe Version mit anderem Inhalt gilt als neu.
    out.set(`${name}@${meta.version} ${meta.integrity}`, { name, version: meta.version, integrity: meta.integrity, inBundle: meta.inBundle });
  }
  return out;
}

/**
 * Stammt der Eintrag aus der Registry? Sonst ist sein Alter nicht prüfbar: Ein Git- oder
 * Tarball-Paket trägt eine beliebige Version und liefe still durch. Rückgabe = Befund oder null.
 */
function foreignSource(doc, { version, integrity, inBundle }) {
  if (inBundle) return null; // steckt im Tarball eines anderen Pakets, hat keine eigene Prüfsumme
  const dist = doc?.versions?.[version]?.dist;
  if (!doc?.versions?.[version]) return 'Version nicht in der npm-Registry, Alter und Herkunft nicht prüfbar';
  const known = [dist?.integrity, dist?.shasum && `sha1-${Buffer.from(dist.shasum, 'hex').toString('base64')}`].filter(Boolean);
  if (known.length > 0 && !known.includes(integrity)) return 'Prüfsumme im Lockfile weicht von der npm-Registry ab';
  return null;
}

// Lockfile am Vergleichsstand. null = kein Vergleich (ohne --base). Gibt es den Stand,
// aber dort noch kein Lockfile (erster PR einer App), gilt alles als neu: {}.
// Ist ein ausdrücklich genannter Stand nicht auflösbar, bricht die Prüfung ab (fail-closed).
function baseLock(dir) {
  if (!base) return null;
  const git = (a) => execFileSync('git', a, { cwd: dir, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 64 * 1024 * 1024 });
  try { git(['rev-parse', '--verify', '-q', `${base}^{commit}`]); }
  catch {
    if (baseExplicit) { console.error(`Vergleichsstand ${base} nicht gefunden (git fetch?).`); process.exit(2); }
    return null;
  }
  try { return JSON.parse(git(['show', `${base}:./package-lock.json`])); }
  catch { return {}; }
}

function lastRelease(doc) {
  let max = 0;
  for (const [k, v] of Object.entries(doc.time || {})) {
    if (k === 'created' || k === 'modified') continue;
    if (!doc.versions?.[k]) continue; // zurückgezogene Versionen zählen nicht
    max = Math.max(max, Date.parse(v));
  }
  return max ? new Date(max).toISOString() : null;
}

// ── Verwendung ───────────────────────────────────────────────────────────────
const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** Kommentare entfernen. Strings bleiben stehen, damit '**\/*.ts' und 'https://…' keinen Kommentar beginnen. */
const stripComments = (text) => text.replace(
  /(["'])(?:\\.|(?!\1)[^\\\n])*\1|`(?:\\[\s\S]|[^\\`])*`|(?<!\\)\/\*[\s\S]*?\*\/|(?<!\\)\/\/[^\n]*|<!--[\s\S]*?-->/g,
  (match) => (/^(\/[/*]|<!--)/.test(match) ? ' ' : match),
);
const read = (file) => { try { return readFileSync(file, 'utf8'); } catch { return ''; } };

/** Eingecheckte und neue Dateien unterhalb von dir, relativ zu dir. */
function listFiles(dir) {
  try {
    const out = execFileSync('git', ['-C', dir, 'ls-files', '-z', '-co', '--exclude-standard'], {
      encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 64 * 1024 * 1024,
    });
    return [...new Set(out.split('\0'))].filter((f) => f && !/(^|\/)(node_modules|dist)\//.test(f));
  } catch {
    console.error(`${dir}: kein Git-Klon, Dateiliste nicht lesbar.`);
    process.exit(2);
  }
}

/**
 * Sucht je direkter Abhängigkeit nach einer Verwendung und gibt die Namen der benutzten
 * zurück. Gezählt wird nur, was das Paket wirklich lädt. Ein Paketname in einem normalen
 * String oder Kommentar reicht nicht, sonst bliebe ein verwaistes Paket unentdeckt.
 */
function usedPackages(dir, pkg, lock, names) {
  // Ein Paketordner im Paketordner (Root-Projekt mit template/backend) zählt für sich.
  const files = listFiles(dir);
  const nested = files.filter((f) => f.endsWith('/package.json')).map((f) => f.slice(0, -'package.json'.length));
  const own = files.filter((f) => !nested.some((n) => f.startsWith(n)));
  const isConfig = (f) => /\.(css|scss|html)$/.test(f) || /(^|\/)([\w.-]+\.config\.[cm]?[jt]s|tsconfig[\w.-]*\.json|\.[\w-]+rc(\.json|\.[cm]?js)?)$/.test(f);
  const load = (list) => list.map((f) => stripComments(read(join(dir, f)))).join('\n');
  const config = load(own.filter(isConfig));
  const code = load(own.filter((f) => /\.[cm]?[jt]sx?$/.test(f)));
  const postcss = load(own.filter((f) => /^postcss\.config\.[cm]?[jt]s$/.test(f)));
  const environments = own.filter((f) => /\.[cm]?[jt]sx?$/.test(f))
    .flatMap((f) => [...read(join(dir, f)).matchAll(/@vitest-environment\s+([\w-]+)/g)].map((m) => m[1]));
  const scripts = Object.values(pkg.scripts || {}).join('\n');
  // Befehle können auch in Workflows, Dockerfiles oder Shell-Skripten des Repos stehen.
  let shell = '';
  try {
    const root = execFileSync('git', ['-C', dir, 'rev-parse', '--show-toplevel'], { encoding: 'utf8' }).trim();
    shell = listFiles(root).filter((f) => /^\.github\/.*\.ya?ml$|\.sh$|(^|\/)Dockerfile[^/]*$/.test(f))
      .map((f) => read(join(root, f)).replace(/^\s*#.*$/gm, '')).join('\n');
  } catch { /* ohne Git gibt listFiles oben schon Exit 2 */ }

  const meta = (name) => lock.packages?.[`node_modules/${name}`] || {};
  const imported = (name) => {
    const spec = `['"\`]${escapeRe(name)}(?:/[^'"\`]*)?['"\`]`;
    // Auch Hüllen wie importESM('x') zählen (ESM-only-Pakete aus CommonJS-Code).
    const call = '\\b[\\w.]*(?:import|require)[\\w.]*\\s*\\(\\s*';
    return new RegExp(`(?:\\bfrom\\s*|\\bimport\\s*|${call})${spec}`, 'i').test(code)
      || new RegExp(`node_modules/${escapeRe(name)}/`).test(`${code}\n${config}\n${scripts}`);
  };
  const configured = (name) => new RegExp(`['"\`]${escapeRe(name)}(?:/[^'"\`]*)?['"\`]`).test(config)
    || new RegExp(`(?<![\\w-])${escapeRe(name)}\\s*:`).test(postcss) // plugins: { tailwindcss: {} }
    || environments.includes(name);
  const runs = (name) => {
    const bin = meta(name).bin;
    const bins = typeof bin === 'string' ? [basename(name)] : Object.keys(bin || {});
    const word = (w) => `(?<![\\w@/.-])${escapeRe(w)}(?![\\w.-])`;
    return new RegExp(word(name)).test(scripts)
      || bins.some((b) => new RegExp(word(b)).test(scripts)
        || new RegExp(`(?:\\bnpx\\s+(?:-\\S+\\s+)*|\\bnpm exec\\s+(?:-\\S+\\s+)*|node_modules/\\.bin/)${escapeRe(b)}(?![\\w.-])`).test(shell));
  };
  // Werkzeuge, die ein anderes Werkzeug selbst nachlädt und die deshalb nirgends stehen.
  const implicit = (name) => (name === '@vitest/coverage-v8' && (/--coverage\b/.test(scripts) || /\bprovider:\s*['"]v8['"]/.test(config)))
    || (name === 'postcss' && postcss !== '')
    || (name === '@types/node' && own.some((f) => /^tsconfig[\w.-]*\.json$/.test(f)));

  const used = new Set(names.filter((n) => imported(n) || configured(n) || runs(n) || implicit(n)));
  // Peers und Typen hängen an anderen Paketen, die selbst Peer sein können: bis nichts dazukommt.
  for (let before = -1; before !== used.size;) {
    before = used.size;
    for (const name of names) {
      if (used.has(name)) continue;
      const typed = /^@types\/(?:([^_]+)__)?(.+)$/.exec(name);
      const target = typed && (typed[1] ? `@${typed[1]}/${typed[2]}` : typed[2]);
      const isPeer = [...used].some((u) => meta(u).peerDependencies?.[name]
        // Optionale Peers nur beim SDK zählen: Es trennt Backend und Frontend so. Bei vite
        // und vitest wären sonst sass, jsdom oder tsx immer „benutzt“.
        && (isOwn(u) || !meta(u).peerDependenciesMeta?.[name]?.optional));
      if (isPeer || (target && (used.has(target) || imported(target)))) used.add(name);
    }
  }
  return used;
}

/** Einträge im Lockfile. Produktion = ohne dev und ohne „dev oder optional“ (devOptional). */
function lockfileSize(lock) {
  const entries = Object.entries(lock.packages || {}).filter(([key]) => key).map(([, meta]) => meta);
  return { total: entries.length, production: entries.filter((m) => !m.dev && !m.devOptional).length };
}

// ── Prüfung ──────────────────────────────────────────────────────────────────
let violations = 0;
let broken = false;

for (const dir of dirs) {
  console.log(`\n── ${dir} ──`);
  const pkg = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'));
  const lockPath = join(dir, 'package-lock.json');
  if (existsSync(join(dir, 'npm-shrinkwrap.json'))) { console.log('  ✗ npm-shrinkwrap.json entfernen: npm zieht sie dem geprüften package-lock.json vor'); violations++; continue; }
  if (!existsSync(lockPath)) { console.log('  ✗ package-lock.json fehlt (npm install ausführen und einchecken)'); violations++; continue; }
  const lock = JSON.parse(readFileSync(lockPath, 'utf8'));
  const reasons = pkg.efa?.dependencyReasons || {};
  const exceptions = pkg.efa?.dependencyExceptions || {};

  // Schlüssel = Name in package.json; bei npm-Aliasen ("x": "npm:echt@1") steht der
  // echte Paketname im Lockfile unter `name` und wird für die Registry genutzt.
  const direct = new Map();
  const realName = new Map();
  // Pflicht-Peers installiert npm mit. In einer App (private) sind sie ein weiterer Weg zu
  // einem Paket, in einer Bibliothek sind sie eine Angabe für deren Nutzer.
  const peers = Object.keys(pkg.peerDependencies || {}).filter((name) => !pkg.peerDependenciesMeta?.[name]?.optional);
  const fields = ['dependencies', 'devDependencies', 'optionalDependencies'].map((field) => Object.keys(pkg[field] || {}));
  for (const names of pkg.private ? [...fields, peers] : fields) {
    for (const name of names) {
      const meta = lock.packages?.[`node_modules/${name}`];
      if (meta?.link) continue;
      direct.set(name, meta?.version || null);
      realName.set(name, meta?.name || name);
    }
  }

  const findings = [];
  const notes = []; // färben nichts rot
  const add = (name, version, text, { exactOnly = false } = {}) => {
    const exc = String(exceptions[`${name}@${version}`] || (!exactOnly && exceptions[name]) || '').trim();
    if (exc.length >= MIN_REASON_LENGTH) findings.push({ ok: true, text: `${name}@${version}: ${text} — Ausnahme: ${exc}` });
    else findings.push({ ok: false, text: `${name}@${version ?? '?'}: ${text}${exactOnly ? ` — Ausnahme nur unter "${name}@${version}"` : ''}` });
  };

  // 1. Begründung
  for (const name of direct.keys()) {
    if (TEMPLATE_BASELINE.has(name)) continue;
    const reason = String(reasons[name] || '').trim();
    if (reason.length < MIN_REASON_LENGTH) {
      findings.push({ ok: false, text: `${name}: neue Abhängigkeit ohne Begründung in package.json → efa.dependencyReasons (warum nötig, warum nicht selbst geschrieben)` });
    }
  }
  for (const name of Object.keys(reasons)) {
    if (!direct.has(name)) findings.push({ ok: false, text: `${name}: steht in efa.dependencyReasons, ist aber keine Abhängigkeit mehr — Eintrag löschen` });
  }

  // 4. Benutzt
  const usage = pkg.efa?.dependencyUsage || {};
  const used = usedPackages(dir, pkg, lock, [...direct.keys()]);
  for (const name of direct.keys()) {
    if (used.has(name)) {
      if (usage[name]) notes.push(`${name}: Verwendung wird inzwischen erkannt, Eintrag in efa.dependencyUsage löschen`);
      continue;
    }
    const why = String(usage[name] || '').trim();
    if (why.length >= MIN_REASON_LENGTH) findings.push({ ok: true, text: `${name}: keine Verwendung erkannt — Begründung: ${why}` });
    else findings.push({ ok: false, text: `${name}: keine Verwendung gefunden. Paket entfernen oder in package.json → efa.dependencyUsage begründen, wo es gebraucht wird` });
  }
  for (const name of Object.keys(usage)) {
    if (!direct.has(name)) findings.push({ ok: false, text: `${name}: steht in efa.dependencyUsage, ist aber keine Abhängigkeit mehr — Eintrag löschen` });
  }

  // 5. Obergrenze
  const size = lockfileSize(lock);
  const max = pkg.efa?.lockfileMax;
  for (const [key, label] of [['total', 'gesamt'], ['production', 'Produktion']]) {
    if (!Number.isInteger(max?.[key])) {
      findings.push({ ok: false, text: `efa.lockfileMax.${key} fehlt in package.json, Ist ${label}: ${size[key]}` });
    } else if (size[key] > max[key]) {
      findings.push({ ok: false, text: `Lockfile ${label}: ${size[key]} Einträge, erlaubt sind ${max[key]} (efa.lockfileMax.${key}). Paket weglassen oder die Zahl in diesem PR bewusst anheben` });
    } else if (max[key] - size[key] > MAX_LOCKFILE_SLACK) {
      findings.push({ ok: false, text: `Lockfile ${label}: ${size[key]} Einträge, efa.lockfileMax.${key} steht mit ${max[key]} zu hoch (höchstens ${MAX_LOCKFILE_SLACK} mehr), auf ${size[key]} senken` });
    } else if (max[key] - size[key] > LOCKFILE_SLACK) {
      notes.push(`Lockfile ${label}: nur noch ${size[key]} von ${max[key]} Einträgen, efa.lockfileMax.${key} nachziehen`);
    }
  }
  console.log(`  Lockfile: ${size.total} Einträge, davon ${size.production} Produktion`);

  // Neue Einträge im Lockfile gegenüber --base
  const current = lockEntries(lock);
  const before = baseLock(dir);
  const baseKeys = before ? lockEntries(before) : null;
  const fresh = baseKeys ? [...current].filter(([key]) => !baseKeys.has(key)).map(([, entry]) => entry) : [];
  const freshKeys = new Set(fresh.map((e) => `${e.name}@${e.version}`));
  if (before) console.log(`  Basis ${base}: ${fresh.length} neue Paketversion(en) im Lockfile${before.packages ? '' : ' (dort noch kein Lockfile, alles gilt als neu)'}`);
  else console.log(`  Kein Lockfile-Stand zum Vergleich${base ? ` (${base})` : ''}: Versionsalter nicht geprüft`);

  const directOnly = [...direct.entries()].filter(([, v]) => v);
  for (const [name, v] of direct) if (!v) add(name, null, 'fehlt im package-lock.json (npm install ausführen)');

  try {
    // 2./3. Direkte Abhängigkeiten
    await pool(directOnly, 8, async ([name, version]) => {
      const doc = await packument(realName.get(name));
      if (!doc) { add(name, version, 'nicht in der npm-Registry gefunden'); return; }
      const foreign = foreignSource(doc, lock.packages[`node_modules/${name}`]);
      if (foreign) add(name, version, foreign, { exactOnly: true });
      const v = doc.versions?.[version];
      if (v?.deprecated) add(name, version, `als deprecated markiert („${String(v.deprecated).slice(0, 120)}“)`);
      if (isOwn(name)) return;
      if (doc.time?.created && days(doc.time.created) < MIN_PACKAGE_AGE_DAYS) {
        add(name, version, `Paket erst seit ${days(doc.time.created)} Tagen auf npm (Minimum ${MIN_PACKAGE_AGE_DAYS})`);
      }
      const last = lastRelease(doc);
      if (last && days(last) > MAX_DAYS_SINCE_RELEASE) {
        add(name, version, `letzte Version vor ${days(last)} Tagen (${last.slice(0, 10)}), gilt als nicht mehr gewartet (Maximum ${MAX_DAYS_SINCE_RELEASE})`);
      }
      if (!SKIP_AGE && freshKeys.has(`${realName.get(name)}@${version}`) && doc.time?.[version] && days(doc.time[version]) < MIN_VERSION_AGE_DAYS) {
        add(name, version, `Version erst ${days(doc.time[version])} Tage alt (Minimum ${MIN_VERSION_AGE_DAYS})`, { exactOnly: true });
      }
      const repo = typeof doc.repository === 'string' ? doc.repository : doc.repository?.url;
      if (await githubArchived(repo)) add(name, version, `GitHub-Repository ist archiviert (${repo})`);
    });

    // 2. Neue transitive Versionen: Herkunft und Versionsalter
    // Mit Prüfsumme: Eine tiefer liegende Kopie eines direkten Pakets kann anderen Inhalt haben.
    const directKeys = new Set(directOnly.map(([n, v]) => `${realName.get(n)}@${v} ${lock.packages[`node_modules/${n}`].integrity}`));
    const transitive = fresh.filter((e) => !directKeys.has(`${e.name}@${e.version} ${e.integrity}`));
    await pool(transitive, 8, async (entry) => {
      const { name, version } = entry;
      const doc = await packument(name);
      const foreign = foreignSource(doc, entry);
      if (foreign) add(name, version, `transitiv neu, ${foreign}`, { exactOnly: true });
      const t = doc?.time?.[version];
      if (!SKIP_AGE && !isOwn(name) && t && days(t) < MIN_VERSION_AGE_DAYS) add(name, version, `transitiv neu, Version erst ${days(t)} Tage alt (Minimum ${MIN_VERSION_AGE_DAYS})`, { exactOnly: true });
    });
  } catch (e) {
    console.log(`  ✗ ${e.message}`);
    broken = true;
    continue;
  }

  for (const f of findings.sort((a, b) => a.text.localeCompare(b.text))) {
    console.log(`  ${f.ok ? '~' : '✗'} ${f.text}`);
    if (!f.ok) violations++;
  }
  for (const n of notes) console.log(`  i ${n}`);
  if (!findings.some((f) => !f.ok)) console.log(`  ✓ ${direct.size} direkte Abhängigkeiten geprüft, keine Verstöße`);
}

console.log('');
if (broken) { console.log('Prüfung unvollständig (Registry nicht erreichbar).'); process.exit(2); }
if (violations) {
  console.log(`${violations} Verstoß/Verstöße. Regeln und Ausnahmen: CLAUDE.md → „Abhängigkeiten“.`);
  if (SKIP_AGE) console.log('(Altersregeln für Versionen waren ausgeschaltet: DEPS_SKIP_AGE=true)');
  process.exit(1);
}
console.log('Dependency-Gate: alles erfüllt.');
