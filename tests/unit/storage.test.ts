import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  SAVE_WARNING,
  STORAGE_KEY,
  isValidLedger,
  load,
  resetToPreload,
  save,
} from '../../src/storage/ledgerStore';
import { preloadLedger } from '../../src/ledger/preload';
import type { Ledger } from '../../src/ledger/types';

function fakeStorage(overrides: Partial<Storage> = {}) {
  const data = new Map<string, string>();
  const s = {
    getItem: (k: string) => (data.has(k) ? (data.get(k) as string) : null),
    setItem: (k: string, v: string) => void data.set(k, v),
    removeItem: (k: string) => void data.delete(k),
    clear: () => data.clear(),
    key: () => null,
    length: 0,
    ...overrides,
  } as Storage;
  return { s, data };
}

describe('REQ-002', () => {
  let store: Map<string, string>;
  beforeEach(() => {
    const f = fakeStorage();
    store = f.data;
    vi.stubGlobal('localStorage', f.s);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('[REQ-002] empty storage loads preload silently', () => {
    const r = load();
    expect(r.resetNotice).toBe(false);
    expect(r.ledger).toEqual(preloadLedger());
  });

  it('[REQ-002] valid stored ledger loads unchanged', () => {
    const l: Ledger = preloadLedger();
    l.entries.push({
      id: 'e1',
      customerId: 'cust-rohan',
      items: [{ menuItemId: 'item-water', name: 'water', quantity: 2, unitPrice: 20 }],
      amount: 40,
      timestamp: 1,
      status: 'active',
    });
    store.set(STORAGE_KEY, JSON.stringify(l));
    const r = load();
    expect(r.resetNotice).toBe(false);
    expect(r.ledger).toEqual(l);
  });

  it('[REQ-002] corrupt JSON resets to preload with notice', () => {
    store.set(STORAGE_KEY, '{not json');
    const r = load();
    expect(r.resetNotice).toBe(true);
    expect(r.ledger).toEqual(preloadLedger());
  });

  it('[REQ-002] structurally invalid data resets to preload with notice', () => {
    store.set(STORAGE_KEY, JSON.stringify({ version: 1, customers: 'x' }));
    expect(load().resetNotice).toBe(true);
    store.set(STORAGE_KEY, JSON.stringify({ ...preloadLedger(), version: 2 }));
    expect(load().resetNotice).toBe(true);
    expect(isValidLedger(null)).toBe(false);
    expect(isValidLedger([])).toBe(false);
  });

  it('[REQ-002] getItem throwing falls back to preload without throwing', () => {
    vi.stubGlobal('localStorage', fakeStorage({
      getItem: () => {
        throw new Error('denied');
      },
    }).s);
    const r = load();
    expect(r.ledger).toEqual(preloadLedger());
  });

  it('[REQ-002] save persists and load round-trips', () => {
    const l = preloadLedger();
    expect(save(l)).toEqual({ ok: true });
    expect(JSON.parse(store.get(STORAGE_KEY) as string)).toEqual(l);
    expect(load().ledger).toEqual(l);
  });

  it('[REQ-002] quota error returns a warning and does not throw', () => {
    vi.stubGlobal('localStorage', fakeStorage({
      setItem: () => {
        throw new DOMException('full', 'QuotaExceededError');
      },
    }).s);
    expect(save(preloadLedger())).toEqual({ ok: false, warning: SAVE_WARNING });
  });

  it('[REQ-002] missing localStorage returns a warning on save', () => {
    vi.stubGlobal('localStorage', undefined);
    expect(save(preloadLedger())).toEqual({ ok: false, warning: SAVE_WARNING });
    expect(load().ledger).toEqual(preloadLedger());
  });

  it('[REQ-002] resetToPreload replaces stored data with preload', () => {
    store.set(STORAGE_KEY, '{bad');
    const l = resetToPreload();
    expect(l).toEqual(preloadLedger());
    expect(JSON.parse(store.get(STORAGE_KEY) as string)).toEqual(preloadLedger());
    expect(load().resetNotice).toBe(false);
  });
});
