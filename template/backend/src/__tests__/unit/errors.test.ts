import { afterEach, describe, expect, it, vi } from 'vitest';
import express from 'express';
import request from '../../../test/helpers/testRequest';
import { jsonErrors } from '../../middleware/errors';

const app = express();
app.use(express.json({ limit: 20 }));
app.post('/echo', (req, res) => { res.json(req.body); });
app.get('/crash', async () => { throw new Error('Passwort=geheim'); });
app.get('/teapot', () => { throw Object.assign(new Error('x'), { status: 418 }); });
app.get('/text', () => { throw 'kein Error-Objekt'; });
app.get('/odd', () => { throw Object.assign(new Error('x'), { status: 200 }); });
app.use(jsonErrors);

afterEach(() => vi.restoreAllMocks());

describe('jsonErrors', () => {
  it('meldet zu große Daten und kaputtes JSON als JSON mit lesbarem Text', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const tooBig = await request(app).post('/echo').send({ text: 'x'.repeat(50) });
    expect([tooBig.status, tooBig.body]).toEqual([413, { error: 'Die Daten sind zu groß.' }]);
    const broken = await request(app).post('/echo').set('Content-Type', 'application/json').send('{"a":');
    expect([broken.status, broken.body]).toEqual([400, { error: 'Die Anfrage ist ungültig.' }]);
  });

  it('verrät bei unerwarteten Fehlern nichts und schreibt sie ins Log', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const res = await request(app).get('/crash');
    expect([res.status, res.body]).toEqual([500, { error: 'Interner Fehler.' }]);
    expect(JSON.parse(log.mock.calls[0][0] as string)).toMatchObject({ level: 'error', method: 'GET', path: '/crash', err: 'Error: Passwort=geheim', stack: expect.stringContaining('errors.test.ts') });
  });

  it('behält andere 4xx-Codes und macht aus unsinnigen Codes 500', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const teapot = await request(app).get('/teapot');
    expect([teapot.status, teapot.body]).toEqual([418, { error: 'Die Anfrage ist nicht möglich.' }]);
    expect(JSON.parse(warn.mock.calls[0][0] as string)).toMatchObject({ level: 'warn', status: 418, path: '/teapot' });
    expect((await request(app).get('/odd')).status).toBe(500);
    expect((await request(app).get('/text')).status).toBe(500);
  });

  it('überlässt eine schon begonnene Antwort Express', () => {
    const next = vi.fn();
    const err = new Error('x');
    jsonErrors(err, {} as express.Request, { headersSent: true } as express.Response, next);
    expect(next).toHaveBeenCalledWith(err);
  });
});
