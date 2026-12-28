/**
 * Ersatz für `supertest` im Umfang der efa-Repos: ruft eine Express-App über einen
 * kurzlebigen Port auf 127.0.0.1 auf.
 *
 *   const res = await request(app).post('/api/x').set('Cookie', c).send({ a: 1 }).expect(201);
 *
 * Jeder Aufruf startet einen eigenen Server und schließt ihn samt Verbindungen, bevor das
 * Ergebnis zurückkommt. Gebunden wird ausdrücklich an 127.0.0.1: Auf einem Port, der nur
 * auf `::` lauscht, darf unter macOS ein fremder Prozess 127.0.0.1 belegen und antwortet dann.
 *
 * Quelle: efa_meta, ci/templates/testhelfer/ – dort ändern und testen, dann kopieren.
 */
/* eslint-disable @typescript-eslint/no-explicit-any -- body und Kopfzeilen sind wie bei supertest untypisiert */
import nodeHttp from 'node:http';
import type { AddressInfo } from 'node:net';

export type App = nodeHttp.RequestListener | nodeHttp.Server | string;
export interface TestResponse {
  status: number;
  statusCode: number;
  /** 2xx */
  ok: boolean;
  /** Content-Type ohne Parameter */
  type: string;
  headers: Record<string, any>;
  /** JSON und Formulare geparst (leeres JSON: `''`), Binärtypen als Buffer, sonst `{}` (Text steht in `text`). */
  body: any;
  text: string;
  get(name: string): any;
}
export type BodyParser = (res: nodeHttp.IncomingMessage, done: (error: Error | null, body: unknown) => void) => void;

interface Cookie { value: string; path: string }
type Jar = Map<string, Cookie>;

const TYPES: Record<string, string> = {
  json: 'application/json', form: 'application/x-www-form-urlencoded', text: 'text/plain', html: 'text/html',
};
/** Dateiendungen für `attach` ohne contentType. Alles andere geht als octet-stream hinaus. */
const MIME: Record<string, string> = {
  txt: 'text/plain', md: 'text/markdown', csv: 'text/csv', html: 'text/html', json: 'application/json',
  pdf: 'application/pdf', zip: 'application/zip', png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg',
  gif: 'image/gif', webp: 'image/webp', svg: 'image/svg+xml', xml: 'application/xml', yaml: 'text/yaml',
  mp3: 'audio/mpeg', m4a: 'audio/mp4', ogg: 'audio/ogg', wav: 'audio/wave', webm: 'video/webm',
  eml: 'message/rfc822', msg: 'application/vnd.ms-outlook',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
};
const BINARY = /^(image|audio|video|font)\/|^application\/(octet-stream|pdf)/;

export class TestCall implements PromiseLike<TestResponse> {
  private readonly app: App;
  private readonly method: string;
  private readonly jar: Jar | undefined;
  private path: string;
  private headers: Record<string, any> = {};
  private payload: unknown;
  private form: FormData | undefined;
  private parser: BodyParser | undefined;
  private expected: { status: number; at: Error } | undefined;
  private limitMs = 0;
  private running: Promise<TestResponse> | undefined;

  constructor(app: App, method: string, path: string, jar?: Jar) {
    this.app = app;
    this.method = method;
    this.path = path;
    this.jar = jar;
  }

  set(name: string | Record<string, any>, value?: any): this {
    for (const [key, v] of typeof name === 'string' ? [[name, value]] : Object.entries(name)) {
      if (v !== undefined) this.headers[String(key).toLowerCase()] = v;
    }
    return this;
  }

  type(type: string): this { return this.set('content-type', TYPES[type] ?? type); }

  /** Objekt → JSON (mehrere Aufrufe werden zusammengeführt), Text → Formular, falls kein Typ gesetzt ist. */
  send(body?: unknown): this {
    if (body === undefined || body === null) return this;
    if (this.payload === undefined) this.payload = body;
    else if (isPlainObject(this.payload) && isPlainObject(body)) this.payload = { ...this.payload, ...body };
    else throw new Error('send: Nur Objekte lassen sich zusammenführen.');
    return this;
  }

  query(params: string | FormValues): this {
    const text = typeof params === 'string' ? params : urlEncode(params);
    if (text) this.path += (this.path.includes('?') ? '&' : '?') + text;
    return this;
  }

  field(name: string, value: string | number | boolean): this {
    (this.form ??= new FormData()).append(name, String(value));
    return this;
  }

  /** Nur Puffer: Ein Text wäre bei supertest ein Dateipfad. */
  attach(name: string, data: Uint8Array, file: string | { filename: string; contentType?: string }): this {
    const { filename, contentType } = typeof file === 'string' ? { filename: file } as { filename: string; contentType?: string } : file;
    const type = contentType ?? MIME[filename.split('.').pop()!.toLowerCase()] ?? 'application/octet-stream';
    (this.form ??= new FormData()).append(name, new Blob([data as any], { type }), filename);
    return this;
  }

  /** Ohne Wirkung, die Antwort wird immer gepuffert. Nur da, damit `.buffer(true).parse(…)` bleibt. */
  buffer(_on = true): this { return this; }

  /** Eigener Leser für den Antwortstrom, sein Ergebnis steht in `body`. */
  parse(parser: BodyParser): this { this.parser = parser; return this; }

  /** Obergrenze für den ganzen Aufruf; danach wird er mit einem Fehler abgebrochen. */
  timeout(ms: number): this { this.limitMs = ms; return this; }

  expect(status: number): this {
    // Fehler hier anlegen, damit der Stacktrace auf die Testzeile zeigt.
    this.expected = { status, at: new Error() };
    return this;
  }

  /** Der Aufruf geht wie bei supertest erst mit `await`/`then` hinaus, und nur einmal. */
  then<A = TestResponse, B = never>(
    ok?: ((res: TestResponse) => A | PromiseLike<A>) | null,
    failed?: ((error: any) => B | PromiseLike<B>) | null,
  ): Promise<A | B> {
    return (this.running ??= this.run()).then(ok, failed);
  }

  catch<B = never>(failed: (error: any) => B | PromiseLike<B>): Promise<TestResponse | B> { return this.then(null, failed); }

  finally(done: () => void): Promise<TestResponse> { return this.then().finally(done); }

  private async run(): Promise<TestResponse> {
    const body = await this.encode();
    if (body) this.headers['content-length'] = body.length;
    const cookies = this.jar && cookieHeader(this.jar, this.path);
    if (cookies && !this.headers.cookie) this.headers.cookie = cookies;

    const target = await open(this.app);
    let res: TestResponse;
    try {
      res = await this.exchange(target, body);
    } finally {
      await target.close();
    }
    if (this.jar) store(this.jar, res.headers['set-cookie']);
    if (this.expected && res.status !== this.expected.status) {
      const { at, status } = this.expected;
      at.message = `${this.method} ${this.path}: Status ${status} erwartet, ${res.status} erhalten: ${res.text.slice(0, 500)}`;
      throw at;
    }
    return res;
  }

  private async encode(): Promise<Buffer | undefined> {
    if (this.form) {
      const encoded = new Response(this.form);
      this.headers['content-type'] = encoded.headers.get('content-type');
      return Buffer.from(await encoded.arrayBuffer());
    }
    const data = this.payload;
    if (data === undefined) return undefined;
    const type = this.headers['content-type'] as string | undefined;
    if (data instanceof Uint8Array) return Buffer.from(data);
    if (typeof data === 'string') {
      if (!type) this.type('form');
      return Buffer.from(data);
    }
    if (type?.includes('urlencoded')) return Buffer.from(urlEncode(data as FormValues));
    if (!type) this.type('json');
    return Buffer.from(JSON.stringify(data));
  }

  private exchange(target: Target, body: Buffer | undefined): Promise<TestResponse> {
    return new Promise((resolve, reject) => {
      // Umlaute, Leerzeichen usw. im Pfad kodieren, vorhandene %-Folgen lassen; ein #Anker geht nie hinaus.
      const path = target.prefix + this.path.replace(/#.*/s, '').replace(/[^\x21-\x7e]+|["<>^`{}]/g, encodeURIComponent);
      const req = nodeHttp.request({
        host: target.host, port: target.port, method: this.method, path, headers: this.headers, agent: false,
      });
      const timer = this.limitMs
        ? setTimeout(() => req.destroy(new Error(`Zeitlimit von ${this.limitMs} ms überschritten`)), this.limitMs)
        : undefined;
      const fail = (error: unknown): void => { clearTimeout(timer); reject(error as Error); };
      req.on('error', fail);
      req.on('response', (res) => {
        const status = res.statusCode!;
        const finish = (parsed: unknown, text: string): void => {
          clearTimeout(timer);
          resolve({
            status, statusCode: status, ok: status >= 200 && status < 300, headers: res.headers, body: parsed, text,
            type: contentType(res).split(';')[0]!.trim(), get: (name) => res.headers[name.toLowerCase()],
          });
        };
        res.on('error', fail);
        if (this.parser) {
          // Wirft der Parser selbst, wäre das hier sonst ein unbehandelter Fehler außerhalb des Tests.
          try {
            this.parser(res, (error, parsed) => { if (error) fail(error); else finish(parsed, ''); });
          } catch (error) { fail(error); }
          return;
        }
        const chunks: Buffer[] = [];
        res.on('data', (chunk: Buffer) => chunks.push(chunk));
        res.on('end', () => {
          const raw = Buffer.concat(chunks);
          try {
            finish(this.method === 'HEAD' ? {} : decode(raw, contentType(res)), raw.toString('utf8'));
          } catch (error) { fail(error); }
        });
      });
      req.end(body);
    });
  }
}

const contentType = (res: nodeHttp.IncomingMessage): string => String(res.headers['content-type'] ?? '');
const isPlainObject = (value: unknown): value is object => (
  typeof value === 'object' && value !== null && !Array.isArray(value) && !(value instanceof Uint8Array)
);

type FormValue = string | number | boolean | null | undefined;
type FormValues = Record<string, FormValue | FormValue[]>;
/** `{ a: 1, b: [2, 3], c: undefined }` → `a=1&b=2&b=3` */
function urlEncode(values: FormValues): string {
  return new URLSearchParams(Object.entries(values).flatMap(([key, value]) => (
    [value].flat().filter((v) => v !== undefined).map((v) => [key, String(v ?? '')])
  ))).toString();
}

function decode(raw: Buffer, type: string): unknown {
  if (/[/+]json\b(?!-)/.test(type)) return raw.length > 0 ? JSON.parse(raw.toString('utf8')) : '';
  if (type.includes('x-www-form-urlencoded')) return Object.fromEntries(new URLSearchParams(raw.toString('utf8')));
  return BINARY.test(type) ? raw : {};
}

interface Target { host: string; port: number | string; prefix: string; close(): Promise<void> }
/** Übergebene, noch nicht lauschende Server: gemeinsam nutzen, der letzte Aufruf schließt. */
const shared = new WeakMap<nodeHttp.Server, { users: number; ready: Promise<void> }>();

async function open(app: App): Promise<Target> {
  if (typeof app === 'string') {
    const url = new URL(app);
    if (url.protocol !== 'http:') throw new Error(`testRequest kann nur http://, nicht ${url.protocol}//`);
    return { host: url.hostname.replace(/^\[|\]$/g, ''), port: url.port || 80, prefix: url.pathname.replace(/\/$/, ''), close: async () => undefined };
  }
  const server = typeof app === 'function' ? nodeHttp.createServer(app) : app;
  const at = (close: () => Promise<void>): Target => (
    { host: '127.0.0.1', port: (server.address() as AddressInfo).port, prefix: '', close }
  );
  let use = shared.get(server);
  if (!use && server.listening) return at(async () => undefined);
  if (!use) shared.set(server, use = { users: 0, ready: listen(server) });
  use.users += 1;
  const own = use;
  await own.ready;
  return at(async () => {
    own.users -= 1;
    if (own.users > 0) return;
    shared.delete(server);
    if (!server.listening) return;
    const closed = new Promise<void>((resolve) => { server.close(() => resolve()); });
    server.closeAllConnections();
    await closed;
  });
}

function listen(server: nodeHttp.Server): Promise<void> {
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => { server.off('error', reject); resolve(); });
  });
}

/** Cookies wie ein Browser: Pfad beachten, `Secure` über http nicht mitschicken, abgelaufene löschen. */
function store(jar: Jar, headers: string[] | undefined): void {
  for (const header of headers ?? []) {
    const [pair = '', ...rest] = header.split(';');
    const name = pair.slice(0, pair.indexOf('=')).trim();
    const attributes = new Map(rest.map((part) => {
      const [key = '', ...value] = part.split('=');
      return [key.trim().toLowerCase(), value.join('=').trim()] as const;
    }));
    const maxAge = attributes.get('max-age');
    const expires = attributes.get('expires');
    const gone = maxAge !== undefined ? Number(maxAge) <= 0 : expires !== undefined && Date.parse(expires) <= Date.now();
    if (gone || attributes.has('secure')) jar.delete(name);
    else jar.set(name, { value: pair.slice(pair.indexOf('=') + 1), path: attributes.get('path') || '/' });
  }
}

function cookieHeader(jar: Jar, path: string): string {
  const pathname = path.split('?')[0]!;
  return [...jar]
    .filter(([, c]) => pathname === c.path || pathname.startsWith(c.path.endsWith('/') ? c.path : `${c.path}/`))
    .map(([name, c]) => `${name}=${c.value}`).join('; ');
}

type Verb = (path: string) => TestCall;
export type TestAgent = Record<'get' | 'post' | 'put' | 'patch' | 'delete' | 'options' | 'head', Verb>;

function client(app: App, jar?: Jar): TestAgent {
  const verb = (method: string): Verb => (path) => new TestCall(app, method, path, jar);
  return {
    get: verb('GET'), post: verb('POST'), put: verb('PUT'), patch: verb('PATCH'),
    delete: verb('DELETE'), options: verb('OPTIONS'), head: verb('HEAD'),
  };
}

const request = Object.assign((app: App): TestAgent => client(app), {
  /** Merkt sich Cookies über mehrere Aufrufe. */
  agent: (app: App): TestAgent => client(app, new Map()),
});
// Nur Typen, damit `request.Test` und `request.Response` wie bei supertest gelten.
// eslint-disable-next-line @typescript-eslint/no-namespace
declare namespace request {
  export type Test = TestCall;
  export type Response = TestResponse;
  export type Agent = TestAgent;
}
export default request;
