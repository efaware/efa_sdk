#!/usr/bin/env node
// Dependency-Gate der efa-one-Apps. Läuft in CI (security.yml) und lokal
// (scripts/ci-local.sh). Prüft die npm-Abhängigkeiten von backend/ und frontend/
// gegen die Regeln aus CLAUDE.md → „Abhängigkeiten“:
//
//   1. Begründung  Jede direkte Abhängigkeit, die nicht schon das Template mitbringt,
//                  steht mit Begründung in package.json → efa.dependencyReasons.
//   2. Nicht zu neu  Das Paket gibt es seit mindestens MIN_PACKAGE_AGE_DAYS Tagen. Jede
//                  Paketversion, die gegenüber --base neu ins Lockfile kommt (direkt oder
//                  transitiv), ist mindestens MIN_VERSION_AGE_DAYS Tage alt.
//   3. Gewartet    Letzte Version höchstens MAX_DAYS_SINCE_RELEASE Tage alt, Version
//                  nicht als deprecated markiert, GitHub-Repo nicht archiviert.
//
// Ausnahmen stehen begründet in package.json → efa.dependencyExceptions
// (Schlüssel `name` oder `name@version`). Eigene Pakete (@efa-one/*) sind von den
// Altersregeln ausgenommen.
//
// Bewusst ohne eigene Abhängigkeiten: nur Node-Standardbibliothek (Node ≥ 20).
//
// Aufruf:  node scripts/check-deps.mjs [--base <git-ref>] [verzeichnis …]
//          Verzeichnisse: Default backend frontend (soweit vorhanden).
//          --base: Lockfile-Stand, gegen den „neu“ bestimmt wird (CI: HEAD^1).
//                  Ohne --base wird origin/main versucht. `--base none` oder kein
//                  Vergleichsstand: kein Versionsalter, nur Begründung, Paketalter
//                  und Wartung (Wochenlauf).
// Umgebung: DEPS_SKIP_AGE=true  Altersregeln für Versionen aus (Dependabot-PRs:
//                               dessen Cooldown greift schon, Sicherheitsupdates
//                               sollen sofort durch)
//           GITHUB_TOKEN/GH_TOKEN  für die Archiv-Prüfung (ohne: 60 Abfragen/Stunde)
//           NPM_REGISTRY        Default https://registry.npmjs.org
// Exit 0 = alles erfüllt, 1 = Verstoß, 2 = Prüfung nicht möglich.

import { readFileSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';

const MIN_VERSION_AGE_DAYS = 7;      // = Dependabot-Cooldown und .npmrc min-release-age
const MIN_PACKAGE_AGE_DAYS = 90;     // ganz neue Pakete: keine Historie, Typosquat-Risiko
const MAX_DAYS_SINCE_RELEASE = 730;  // zwei Jahre ohne Release = nicht mehr gewartet
const MIN_REASON_LENGTH = 20;

const OWN_SCOPES = ['@efa-one/'];

// Was das Template selbst mitbringt. Diese Pakete brauchen keine Begründung,
// die übrigen Regeln gelten für sie trotzdem. Beim Ändern des Templates mitziehen.
const TEMPLATE_BASELINE = new Set([
  // backend
  '@efa-one/sdk', 'cors', 'express', 'jsonwebtoken', 'multer', 'pg',
  '@eslint/js', '@types/cors', '@types/express',
  '@types/jsonwebtoken', '@types/multer', '@types/node', '@types/pg', '@types/supertest',
  '@vitest/coverage-v8', 'eslint', 'supertest', 'ts-node', 'tsconfig-paths', 'typescript',
  'typescript-eslint', 'vitest',
  // frontend
  '@radix-ui/react-dialog', '@radix-ui/react-dropdown-menu', '@radix-ui/react-tooltip',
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
if (dirs.length === 0) for (const d of ['backend', 'frontend']) if (existsSync(join(d, 'package.json'))) dirs.push(d);
if (dirs.length === 0) { console.error('Kein backend/ oder frontend/ mit package.json gefunden.'); process.exit(2); }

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
    if (!key || meta.link || !meta.version) continue;
    const name = meta.name || key.slice(key.lastIndexOf('node_modules/') + 'node_modules/'.length);
    out.set(`${name}@${meta.version}`, { name, version: meta.version });
  }
  return out;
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

// ── Prüfung ──────────────────────────────────────────────────────────────────
let violations = 0;
let broken = false;

for (const dir of dirs) {
  console.log(`\n── ${dir} ──`);
  const pkg = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'));
  const lockPath = join(dir, 'package-lock.json');
  if (!existsSync(lockPath)) { console.log('  ✗ package-lock.json fehlt (npm install ausführen und einchecken)'); violations++; continue; }
  const lock = JSON.parse(readFileSync(lockPath, 'utf8'));
  const reasons = pkg.efa?.dependencyReasons || {};
  const exceptions = pkg.efa?.dependencyExceptions || {};

  // Schlüssel = Name in package.json; bei npm-Aliasen ("x": "npm:echt@1") steht der
  // echte Paketname im Lockfile unter `name` und wird für die Registry genutzt.
  const direct = new Map();
  const realName = new Map();
  for (const field of ['dependencies', 'devDependencies', 'optionalDependencies']) {
    for (const name of Object.keys(pkg[field] || {})) {
      const meta = lock.packages?.[`node_modules/${name}`];
      if (meta?.link) continue;
      direct.set(name, meta?.version || null);
      realName.set(name, meta?.name || name);
    }
  }

  const findings = [];
  const add = (name, version, text) => {
    const exc = exceptions[`${name}@${version}`] || exceptions[name];
    if (exc) findings.push({ ok: true, text: `${name}@${version}: ${text} — Ausnahme: ${exc}` });
    else findings.push({ ok: false, text: `${name}@${version ?? '?'}: ${text}` });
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

  // Neue Einträge im Lockfile gegenüber --base
  const current = lockEntries(lock);
  const before = baseLock(dir);
  const baseKeys = before ? lockEntries(before) : null;
  const fresh = baseKeys ? [...current.values()].filter((e) => !baseKeys.has(`${e.name}@${e.version}`)) : [];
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
        add(name, version, `Version erst ${days(doc.time[version])} Tage alt (Minimum ${MIN_VERSION_AGE_DAYS})`);
      }
      const repo = typeof doc.repository === 'string' ? doc.repository : doc.repository?.url;
      if (await githubArchived(repo)) add(name, version, `GitHub-Repository ist archiviert (${repo})`);
    });

    // 2. Neue transitive Versionen: nur das Versionsalter
    if (!SKIP_AGE) {
      const directKeys = new Set(directOnly.map(([n, v]) => `${realName.get(n)}@${v}`));
      const transitive = fresh.filter((e) => !directKeys.has(`${e.name}@${e.version}`) && !isOwn(e.name));
      await pool(transitive, 8, async ({ name, version }) => {
        const doc = await packument(name);
        const t = doc?.time?.[version];
        if (t && days(t) < MIN_VERSION_AGE_DAYS) add(name, version, `transitiv neu, Version erst ${days(t)} Tage alt (Minimum ${MIN_VERSION_AGE_DAYS})`);
      });
    }
  } catch (e) {
    console.log(`  ✗ ${e.message}`);
    broken = true;
    continue;
  }

  for (const f of findings.sort((a, b) => a.text.localeCompare(b.text))) {
    console.log(`  ${f.ok ? '~' : '✗'} ${f.text}`);
    if (!f.ok) violations++;
  }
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
