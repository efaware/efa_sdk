/**
 * HTTP-Attrappe für Backend-Tests, Ersatz für `msw`/`msw/node` im Umfang der efa-Repos.
 *
 * Zwei Schichten:
 *  1. `globalThis.fetch` läuft durch die Handler (`http.get(...)`, `server.use(...)`).
 *  2. Was an fetch vorbeigeht (node:http/https, undici mit eigenem Dispatcher, tls,
 *     WebSocket), endet in `net.Socket.connect`. Dort werden Verbindungen zu fremden
 *     Hosts abgewiesen und als unbehandelte Anfrage gemeldet. Loopback bleibt offen,
 *     damit Test-App, Testserver und Postgres erreichbar sind.
 *
 * Quelle: efa_meta, ci/templates/testhelfer/ – dort ändern und testen, dann kopieren.
 */
import net from 'node:net';

export type PathParams = Record<string, string>;
export interface ResolverInfo { request: Request; params: PathParams }
type ResolverResult = Response | undefined | void;
export type HttpResponseResolver = (info: ResolverInfo) => ResolverResult | Promise<ResolverResult>;
export interface HttpHandler {
  method: string;
  match(url: URL): PathParams | null;
  resolver: HttpResponseResolver;
}

/** `http`: eine fetch-Anfrage ohne passenden Handler. `tcp`: eine Verbindung an fetch vorbei. */
export type UnhandledFrame =
  | { protocol: 'http'; data: { request: Request } }
  | { protocol: 'tcp'; data: { url: URL } };
export type UnhandledFrameCallback = (info: { frame: UnhandledFrame; defaults: { error(): void } }) => unknown;
export interface ListenOptions {
  /**
   * `error` (Vorgabe): melden und als Netzwerkfehler abbrechen, Loopback durchlassen.
   * `bypass`: alles ungeprüft ins Netz lassen.
   * Funktion: kehrt sie zurück, geht die fetch-Anfrage ins Netz, wirft sie, bricht die
   * Anfrage ab. Eine `tcp`-Verbindung wird in jedem Fall abgewiesen.
   */
  onUnhandledFrame?: 'error' | 'bypass' | UnhandledFrameCallback;
}
export interface MockedEvent { request: Request; response: Response }

const PASSTHROUGH = new Response(null);
/** Vom Handler zurückgegeben: Anfrage unverändert ins Netz schicken. */
export const passthrough = (): Response => PASSTHROUGH;
export const delay = (ms: number): Promise<void> => new Promise((resolve) => { setTimeout(resolve, ms); });

function withBody(body: string, type: string, init: ResponseInit = {}): Response {
  const headers = new Headers(init.headers);
  if (!headers.has('content-type')) headers.set('content-type', type);
  if (!headers.has('content-length')) headers.set('content-length', String(Buffer.byteLength(body)));
  return new Response(body, { ...init, headers });
}

export class HttpResponse extends Response {
  static override json(body?: unknown, init?: ResponseInit): Response {
    return withBody(JSON.stringify(body) ?? '', 'application/json', init);
  }

  static text(body = '', init?: ResponseInit): Response {
    return withBody(body, 'text/plain', init);
  }
  // HttpResponse.error() kommt von Response: `fetch` wirft dann `TypeError: Failed to fetch`.
}

/** Muster: voller Pfad mit `:name` und `*` (auch über `/` hinweg) oder RegExp. Query zählt nicht. */
function compile(pattern: string | RegExp): HttpHandler['match'] {
  if (pattern instanceof RegExp) {
    // Ohne g/y, sonst merkt sich die RegExp die letzte Fundstelle.
    const re = new RegExp(pattern.source, pattern.flags.replace(/[gy]/g, ''));
    return (url) => (re.test(url.origin + url.pathname) ? {} : null);
  }
  const names: string[] = [];
  const source = pattern.split('?')[0]!
    .replace(/[.+^${}()|[\]\\]/g, '\\$&')
    .replace(/\*/g, '.*')
    .replace(/(?<=\/):(\w+)/g, (_all, name: string) => { names.push(name); return '([^/]+)'; })
    .replace(/\/$/, '');
  const re = new RegExp(`^${source}/?$`);
  return (url) => {
    const found = re.exec(url.origin + url.pathname);
    return found && Object.fromEntries(names.map((name, i) => [name, decodeURIComponent(found[i + 1]!)]));
  };
}

const on = (method: string) => (pattern: string | RegExp, resolver: HttpResponseResolver): HttpHandler => (
  { method, match: compile(pattern), resolver }
);
export const http = {
  get: on('GET'), post: on('POST'), put: on('PUT'), patch: on('PATCH'),
  delete: on('DELETE'), head: on('HEAD'), options: on('OPTIONS'), all: on('*'),
};

const networkError = (cause: unknown): TypeError => Object.assign(new TypeError('Failed to fetch'), { cause });
const isLoopback = (host: string): boolean => /^(localhost|127(\.\d+){3}|0\.0\.0\.0|\[?::1\]?|::ffff:127(\.\d+){3})$/i.test(host);
const printError = (what: string): void => {
  console.error(`[mockHttp] Kein Stub für ${what}. Handler ergänzen oder im Test per server.use(...) stubben.`);
};

export interface MockServer {
  listen(options?: ListenOptions): void;
  close(): void;
  use(...handlers: HttpHandler[]): void;
  resetHandlers(...handlers: HttpHandler[]): void;
  events: { on(event: 'response:mocked', listener: (event: MockedEvent) => void): void };
}

export function setupServer(...initial: HttpHandler[]): MockServer {
  let handlers = [...initial];
  let active = false;
  let mode: NonNullable<ListenOptions['onUnhandledFrame']> = 'error';
  let realFetch = globalThis.fetch;
  let removeGuard = (): void => undefined;
  const listeners: Array<(event: MockedEvent) => void> = [];
  /** Hosts, die ein Handler per passthrough() ausdrücklich freigegeben hat. */
  const released = new Set<string>();

  async function onUnhandled(frame: UnhandledFrame, what: string): Promise<void> {
    if (mode === 'bypass') return;
    const defaults = { error: (): void => printError(what) };
    if (mode === 'error') {
      defaults.error();
      throw new Error(`Kein Stub für ${what}`);
    }
    await mode({ frame, defaults });
  }

  async function answer(request: Request): Promise<Response> {
    request.signal.throwIfAborted();
    const url = new URL(request.url);
    for (const handler of handlers) {
      if (handler.method !== '*' && handler.method !== request.method) continue;
      const params = handler.match(url);
      if (!params) continue;
      let response: ResolverResult;
      try {
        response = await untilAborted(handler.resolver({ request: request.clone(), params }), request.signal);
      } catch (error) {
        if (request.signal.aborted) throw request.signal.reason;
        // Wie msw: ein Fehler im Handler wird zur 500, eine geworfene Response zur Antwort.
        // Mit Meldung: Fängt der geprüfte Code die 500 ab, bliebe ein kaputter Handler
        // (oder ein `expect` darin) sonst unsichtbar.
        if (!(error instanceof Response)) console.error(`[mockHttp] Fehler im Handler für ${request.method} ${request.url}:`, error);
        response = error instanceof Response ? error : HttpResponse.json(
          { name: (error as Error)?.name, message: (error as Error)?.message ?? String(error) },
          { status: 500, statusText: 'Unhandled Exception' },
        );
      }
      if (!response) continue;
      if (response === PASSTHROUGH) {
        released.add(url.hostname);
        return realFetch(request);
      }
      if (response.type === 'error') throw networkError(response);
      Object.defineProperty(response, 'url', { value: request.url, configurable: true });
      for (const listener of listeners) listener({ request, response });
      return response;
    }
    if (mode !== 'error' || !isLoopback(url.hostname)) {
      try {
        await onUnhandled({ protocol: 'http', data: { request } }, `${request.method} ${request.url}`);
      } catch (error) {
        throw networkError(error);
      }
      released.add(url.hostname);
    }
    return realFetch(request);
  }

  async function mockedFetch(input: Parameters<typeof fetch>[0], init?: RequestInit): Promise<Response> {
    // Ein Test kann diese Funktion über das eigene close() hinaus festhalten (vi.stubGlobal).
    if (!active) return realFetch(input, init);
    let request = new Request(input, init);
    for (let hops = 0; ; hops++) {
      const response = await answer(request);
      const location = response.status >= 300 && response.status < 400 ? response.headers.get('location') : null;
      if (!location || request.redirect === 'manual') return response;
      if (request.redirect === 'error' || hops === 20) throw networkError(new Error('unexpected redirect'));
      request = redirected(request, response.status, new URL(location, request.url));
    }
  }

  function reject(host: string, port: unknown): Error {
    const url = new URL(`tcp://${host.includes(':') && !host.startsWith('[') ? `[${host}]` : host}:${String(port)}`);
    const what = `${url.href} (an fetch vorbei)`;
    // Der Rückruf darf werfen oder asynchron sein; abgewiesen wird auf jeden Fall.
    onUnhandled({ protocol: 'tcp', data: { url } }, what).catch(() => undefined);
    return Object.assign(new Error(`mockHttp: kein Stub für ${what}`), { code: 'ECONNREFUSED' });
  }

  return {
    listen(options = {}) {
      mode = options.onUnhandledFrame ?? 'error';
      if (active) return;
      active = true;
      realFetch = globalThis.fetch;
      globalThis.fetch = mockedFetch as typeof fetch;
      removeGuard = guardSockets((host) => mode === 'bypass' || released.has(host), reject);
    },
    close() {
      if (!active) return;
      active = false;
      // Nur zurücksetzen, was noch von hier stammt, nicht den Stub eines Tests.
      if (globalThis.fetch === mockedFetch) globalThis.fetch = realFetch;
      removeGuard();
      released.clear();
    },
    use(...added) { handlers = [...added, ...handlers]; },
    resetHandlers(...next) {
      handlers = next.length > 0 ? next : [...initial];
      released.clear();
    },
    events: { on(_event, listener) { listeners.push(listener); } },
  };
}

/** Folgeanfrage einer 3xx-Antwort nach den fetch-Regeln (POST → GET, keine Anmeldung an fremde Hosts). */
function redirected(from: Request, status: number, target: URL): Request {
  const headers = new Headers(from.headers);
  if (target.origin !== new URL(from.url).origin) for (const name of ['authorization', 'cookie']) headers.delete(name);
  const toGet = status === 303 || (status < 303 && from.method === 'POST');
  // answer() liest nur Kopien der Anfrage, der Rumpf ist hier also noch da (307/308).
  const body = toGet ? null : from.body;
  if (toGet) for (const name of ['content-type', 'content-length']) headers.delete(name);
  const init = { method: toGet ? 'GET' : from.method, headers, body, signal: from.signal, duplex: 'half' };
  return new Request(target, init as RequestInit);
}

/** Wartet auf den Handler, bricht aber ab, sobald der Aufrufer abbricht. */
async function untilAborted<T>(work: T | Promise<T>, signal: AbortSignal): Promise<T> {
  let onAbort = (): void => undefined;
  const aborted = new Promise<never>((_resolve, reject) => {
    onAbort = () => reject(signal.reason as Error);
    signal.addEventListener('abort', onAbort, { once: true });
  });
  try {
    return await Promise.race([work, aborted]);
  } finally {
    signal.removeEventListener('abort', onAbort);
  }
}

type ConnectOptions = Partial<net.TcpNetConnectOpts> & { path?: string };

/**
 * Hängt sich in `net.Socket.prototype.connect`, durch das jede ausgehende Verbindung von
 * Node läuft. Ein Name mit eigener Auflösung (`lookup`) wird erst am Ergebnis gemessen:
 * So prüfen Tests echte Transportwege, indem sie einen Namen auf Loopback zeigen lassen.
 */
function guardSockets(isFree: (host: string) => boolean, reject: (host: string, port: unknown) => Error): () => void {
  const proto = net.Socket.prototype as unknown as { connect(...args: unknown[]): net.Socket };
  const original = proto.connect;
  function guarded(this: net.Socket, ...args: unknown[]): net.Socket {
    // net.connect() reicht ein vorbereitetes Array [Optionen, Rückruf] weiter.
    const list = Array.isArray(args[0]) ? args[0] as unknown[] : args;
    const [first, second] = list;
    const options: ConnectOptions = typeof first === 'object' && first !== null
      ? first as ConnectOptions
      : { port: first as number, host: typeof second === 'string' ? second : 'localhost' };
    const host = options.host ?? 'localhost';
    const isPath = typeof options.path === 'string' && options.port === undefined;
    const isPipe = typeof first === 'string' && !/^\d+$/.test(first);
    if (isPath || isPipe || isLoopback(host) || isFree(host)) return original.apply(this, args);

    if (options.lookup && net.isIP(host) === 0) {
      const lookup = options.lookup;
      list[0] = { ...options, lookup: ((name, opts, callback) => lookup(name, opts, (error, address, family) => {
        const all = Array.isArray(address) ? address.map((entry) => entry.address) : [address];
        if (!error && !all.every(isLoopback)) callback(reject(name, options.port), '', 0);
        else callback(error, address, family);
      })) satisfies net.LookupFunction };
      return original.apply(this, args);
    }
    const error = reject(host, options.port);
    process.nextTick(() => this.destroy(error));
    return this;
  }
  proto.connect = guarded;
  return () => { if (proto.connect === guarded) proto.connect = original; };
}
