import '../../../test/helpers/session';
import http from 'node:http';
import type { AddressInfo } from 'node:net';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { http as stub, HttpResponse, setupServer } from '../../../test/helpers/mockHttp';

/** `session` und `mockHttp` ersetzen beide `fetch`. Zusammen dürfen sie sich nicht im Kreis aufrufen. */

const sdkFetch = globalThis.fetch; // so merkt es sich das SDK beim Laden
const mock = setupServer(stub.get('https://dienst.example/x', () => HttpResponse.json({ von: 'mock' })));
const local = http.createServer((_req, res) => { res.end('lokal'); });

beforeAll(async () => {
  await new Promise<void>((resolve) => { local.listen(0, '127.0.0.1', resolve); });
  mock.listen();
});
afterAll(async () => {
  mock.close();
  await new Promise((resolve) => { local.close(resolve); local.closeAllConnections(); });
});

describe('session zusammen mit mockHttp', () => {
  it.each([['vom SDK gemerkt', () => sdkFetch], ['aktuell', () => globalThis.fetch]])('fetch (%s) erreicht Attrappe und localhost', async (_name, pick) => {
    expect(await (await pick()('https://dienst.example/x')).json()).toEqual({ von: 'mock' });
    const url = `http://127.0.0.1:${(local.address() as AddressInfo).port}/`;
    expect(await (await pick()(url)).text()).toBe('lokal');
  });
});
