import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createElement } from 'react';
import { renderToString } from 'react-dom/server';

/** Reiter und Filter in der Adresse. Der Router ist gemockt: geprüft wird, was gelesen und geschrieben wird. */
type Updater = (prev: URLSearchParams) => URLSearchParams;
let params = new URLSearchParams();
const setParams = vi.fn((update: Updater, _opts?: { replace?: boolean }) => { params = update(params); });
vi.mock('react-router-dom', () => ({ useSearchParams: () => [params, setParams] }));

import { useUrlState } from '../src/frontend/urlState';

const TABS = ['ueberblick', 'termine'] as const;
type Tab = (typeof TABS)[number];

function read(): [Tab, (t: Tab) => void] {
  let out: [Tab, (t: Tab) => void] | undefined;
  function Probe() { out = useUrlState<Tab>('tab', 'ueberblick', TABS); return null; }
  renderToString(createElement(Probe));
  return out!;
}

beforeEach(() => { params = new URLSearchParams(); setParams.mockClear(); });

describe('useUrlState', () => {
  it('liest den Wert aus der Adresse, Unbekanntes gilt als Standard', () => {
    expect(read()[0]).toBe('ueberblick');
    params = new URLSearchParams('tab=termine');
    expect(read()[0]).toBe('termine');
    params = new URLSearchParams('tab=quatsch');
    expect(read()[0]).toBe('ueberblick');
  });

  it('schreibt mit replace, lässt andere Werte stehen, der Standard steht nicht in der Adresse', () => {
    params = new URLSearchParams('umfang=alle');
    read()[1]('termine');
    expect(params.toString()).toBe('umfang=alle&tab=termine');
    expect(setParams).toHaveBeenLastCalledWith(expect.any(Function), { replace: true });
    read()[1]('ueberblick');
    expect(params.toString()).toBe('umfang=alle');
  });
});
