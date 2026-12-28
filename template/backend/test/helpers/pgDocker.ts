/**
 * Wegwerf-Postgres für Integrationstests über die Docker-CLI, Ersatz für
 * `@testcontainers/postgresql`. Braucht nur `docker` im PATH (Docker Desktop, GitHub-Runner).
 *
 * Aufgeräumt wird mehrfach: `stop()`, Prozessende, SIGINT/SIGTERM/SIGHUP. Nach einem harten
 * Abbruch (SIGKILL) entfernt der nächste Lauf auf demselben Rechner den Rest, erkennbar daran,
 * dass der Prozess aus dem Label nicht mehr lebt. Container laufender Sitzungen bleiben unberührt.
 * Reste, deren Rechnername nicht (mehr) passt, verschwinden nach einem Tag.
 *
 * Quelle: efa_meta, ci/templates/testhelfer/ – dort ändern und testen, dann kopieren.
 */
import { execFile, execFileSync } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync } from 'node:fs';
import net from 'node:net';
import { hostname } from 'node:os';
import { dirname, join } from 'node:path';

const LABEL = 'efa.testhelfer.pg';
const MAX_AGE_MS = 24 * 3_600_000;
const START_TIMEOUT_MS = 60_000;
const SIGNALS = ['SIGINT', 'SIGTERM', 'SIGHUP'] as const;

export interface TestPostgres {
  id: string;
  host: string;
  port: number;
  username: string;
  password: string;
  /** Verbindung zur Wartungsdatenbank `postgres`. */
  adminUri: string;
  /** Kommando im Container. Ein Exit-Code ungleich 0 ist kein Fehler, sondern steht im Ergebnis. */
  exec(argv: string[]): Promise<{ exitCode: number; output: string }>;
  stop(): Promise<void>;
}

function docker(args: string[], timeout = 0): Promise<{ exitCode: number; output: string }> {
  return new Promise((resolve, reject) => {
    execFile('docker', args, { maxBuffer: 1 << 24, timeout }, (error, stdout, stderr) => {
      if (error && typeof error.code !== 'number') {
        reject(new Error(error.killed ? `docker ${args[0]}: nach ${timeout} ms abgebrochen` : `docker ist nicht aufrufbar: ${error.message}`));
      } else resolve({ exitCode: error ? Number(error.code) : 0, output: error ? stdout + stderr : stdout });
    });
  });
}

async function dockerOk(args: string[]): Promise<string> {
  const { exitCode, output } = await docker(args);
  if (exitCode !== 0) throw new Error(`docker ${args[0]} endete mit ${exitCode}: ${output.trim()}`);
  return output.trim();
}

/**
 * Das Postgres-Image samt Digest aus der `docker-compose.yml` des Repos. So testet die Suite
 * dasselbe Image, das ausgeliefert wird, und Dependabot pflegt den Digest an einer Stelle.
 */
export function composePostgresImage(from = process.cwd()): string {
  for (let dir = from; ; dir = dirname(dir)) {
    const file = join(dir, 'docker-compose.yml');
    const image = existsSync(file) && /^\s*image:\s*["']?(postgres:[^\s"'#]+)/m.exec(readFileSync(file, 'utf8'))?.[1];
    if (image) return image;
    if (dirname(dir) === dir) throw new Error(`Keine docker-compose.yml mit postgres-Image oberhalb von ${from}, Image bitte übergeben.`);
  }
}

/**
 * Container entfernen, deren Testprozess nicht mehr lebt. Eine PID sagt nur auf demselben
 * Rechner (und im selben Container) etwas aus, und macOS wechselt den Rechnernamen mit dem
 * Netz. Passt der Name nicht, entscheidet deshalb das Alter.
 */
async function removeOrphans(): Promise<void> {
  const list = await dockerOk(['ps', '-a', '--filter', `label=${LABEL}`, '--format', `{{.ID}} {{.Label "${LABEL}"}}`]);
  const orphans = list.split('\n').filter(Boolean).map((line) => line.split(' ')).filter(([, owner = '']) => {
    const [host, pid, started] = owner.split('/');
    return host === hostname() ? !isAlive(Number(pid)) : Date.now() - Number(started) > MAX_AGE_MS;
  }).map(([id]) => id!);
  // Zwei Läufe können denselben Rest finden, dann scheitert einer: egal.
  if (orphans.length > 0) await docker(['rm', '-fv', ...orphans]);
}

function isAlive(pid: number): boolean {
  try { process.kill(pid, 0); return true; } catch (error) { return (error as NodeJS.ErrnoException).code === 'EPERM'; }
}

export async function startPostgres(image = composePostgresImage()): Promise<TestPostgres> {
  await removeOrphans();
  const username = 'test';
  const password = randomBytes(16).toString('hex');
  // Der Name steht vor dem Start fest: So räumt ein Abbruch auch während `docker run` auf.
  const name = `efa-test-pg-${randomBytes(6).toString('hex')}`;
  const guard = { created: false };
  const release = removeOnExit(name, guard);
  const stop = async (): Promise<void> => {
    release();
    await docker(['rm', '-fv', name]);
  };
  try {
    const id = await dockerOk(['run', '-d', '--rm', '--name', name, '--label', `${LABEL}=${hostname()}/${process.pid}/${Date.now()}`,
      '-e', `POSTGRES_USER=${username}`, '-e', `POSTGRES_PASSWORD=${password}`, '-e', 'POSTGRES_DB=postgres',
      '--tmpfs', '/var/lib/postgresql/data', '-p', '127.0.0.1::5432', image, 'postgres', '-c', 'fsync=off']);
    guard.created = true;
    const port = Number((await dockerOk(['port', name, '5432/tcp'])).split('\n')[0]!.split(':').pop());
    await waitUntilReady(name, port);
    return {
      id, host: '127.0.0.1', port, username, password, stop,
      adminUri: `postgres://${username}:${password}@127.0.0.1:${port}/postgres`,
      exec: (argv) => docker(['exec', name, ...argv]),
    };
  } catch (error) {
    await stop().catch(() => undefined);
    throw error;
  }
}

/**
 * Das Image startet Postgres zweimal: erst nur auf dem Unix-Socket zum Einrichten, dann richtig.
 * `pg_isready -h 127.0.0.1` fragt über TCP und sieht deshalb nur den zweiten Start. Stirbt der
 * Container vorher, endet `docker exec` sofort mit einem Fehler statt erst nach dem Zeitlimit.
 */
async function waitUntilReady(name: string, port: number): Promise<void> {
  const { exitCode, output } = await docker(
    ['exec', name, 'sh', '-c', 'until pg_isready -q -h 127.0.0.1; do sleep 0.1; done'], START_TIMEOUT_MS,
  );
  if (exitCode !== 0) throw new Error(`Postgres-Container ist beim Start gestorben (${exitCode}): ${output.trim()}`);
  // Und noch einmal von außen, durch die Portweiterleitung von Docker.
  for (const until = Date.now() + 10_000; !(await answersSslRequest(port));) {
    if (Date.now() > until) throw new Error(`Postgres antwortet nicht auf 127.0.0.1:${port}`);
    await new Promise((resolve) => { setTimeout(resolve, 100); });
  }
}

/** Kürzester Austausch im Postgres-Protokoll: SSLRequest senden, ein Byte (`N` oder `S`) zurück. */
function answersSslRequest(port: number): Promise<boolean> {
  return new Promise((resolve) => {
    const socket = net.connect({ host: '127.0.0.1', port, timeout: 2000 });
    const done = (ok: boolean): void => { socket.destroy(); resolve(ok); };
    socket.once('connect', () => socket.write(Buffer.from([0, 0, 0, 8, 4, 210, 22, 47])));
    socket.once('data', (data) => done(data[0] === 0x4e || data[0] === 0x53));
    for (const event of ['error', 'timeout', 'close'] as const) socket.once(event, () => done(false));
  });
}

/**
 * Container beim Prozessende entfernen. Die Rückgabe meldet die Handler wieder ab. Solange
 * `docker run` noch läuft, gibt es den Container womöglich erst gleich: dann kurz nachfassen.
 */
function removeOnExit(name: string, guard: { created: boolean }): () => void {
  const remove = (): void => {
    for (const until = Date.now() + 5000; ;) {
      try {
        // Bei Erfolg nennt `docker rm` den Namen, einen unbekannten meldet es nur auf stderr.
        const removed = execFileSync('docker', ['rm', '-fv', name], { stdio: ['ignore', 'pipe', 'ignore'], timeout: 20_000, encoding: 'utf8' });
        if (removed.includes(name)) return;
      } catch { /* unbekannt oder schon weg */ }
      if (guard.created || Date.now() > until) return;
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 200);
    }
  };
  const onSignal = (signal: NodeJS.Signals): void => {
    release();
    remove();
    // Hört sonst niemand auf das Signal, soll es wirken wie ohne diesen Handler.
    if (process.listenerCount(signal) === 0) process.kill(process.pid, signal);
  };
  const release = (): void => {
    process.off('exit', remove);
    for (const signal of SIGNALS) process.off(signal, onSignal);
  };
  process.once('exit', remove);
  for (const signal of SIGNALS) process.on(signal, onSignal);
  return release;
}
