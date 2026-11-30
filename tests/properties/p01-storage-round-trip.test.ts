import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import fc from 'fast-check';
import type { Ledger } from '../../src/ledger/types';
import { save, load } from '../../src/storage/ledgerStore';

function installMemoryStorage(): void {
  const data = new Map<string, string>();
  const mock = {
    getItem: (k: string) => (data.has(k) ? (data.get(k) as string) : null),
    setItem: (k: string, v: string) => void data.set(k, String(v)),
    removeItem: (k: string) => void data.delete(k),
    clear: () => data.clear(),
    key: (i: number) => Array.from(data.keys())[i] ?? null,
    get length() {
      return data.size;
    },
  };
  vi.stubGlobal('localStorage', mock);
}

const num = fc
  .double({ noNaN: true, noDefaultInfinity: true })
  .map((n) => (Object.is(n, -0) ? 0 : n));
const str = fc.string();
const strArr = fc.array(str, { maxLength: 4 });
const status = fc.constantFrom('active' as const, 'deleted' as const);

const customer = fc.record({ id: str, name: str, synonyms: strArr });
const menuItem = fc.record({ id: str, name: str, price: num, synonyms: strArr });
const line = fc.record({ menuItemId: str, name: str, quantity: num, unitPrice: num });
const entry = fc.oneof(
  fc.record({
    id: str,
    customerId: str,
    items: fc.array(line, { maxLength: 4 }),
    amount: num,
    timestamp: num,
    status,
  }),
  fc.record({
    id: str,
    customerId: str,
    items: fc.array(line, { maxLength: 4 }),
    amount: num,
    timestamp: num,
    status,
    deletedAt: num,
  }),
);
const payment = fc.oneof(
  fc.record({ id: str, customerId: str, amount: num, timestamp: num, status }),
  fc.record({ id: str, customerId: str, amount: num, timestamp: num, status, deletedAt: num }),
);

const ledgerArb: fc.Arbitrary<Ledger> = fc.record({
  version: fc.constant(1 as const),
  customers: fc.array(customer, { maxLength: 5 }),
  menu: fc.array(menuItem, { maxLength: 5 }),
  entries: fc.array(entry, { maxLength: 5 }),
  payments: fc.array(payment, { maxLength: 5 }),
});

describe('REQ-002', () => {
  beforeEach(installMemoryStorage);
  afterEach(() => vi.unstubAllGlobals());

  it('Feature: voice-udhaar, Property 1: Storage round-trip', () => {
    fc.assert(
      fc.property(ledgerArb, (ledger) => {
        localStorage.clear();
        const saved = save(ledger);
        expect(saved).toEqual({ ok: true });
        const result = load();
        expect(result.resetNotice).toBe(false);
        expect(result.ledger).toEqual(ledger);
      }),
      { numRuns: 100 },
    );
  });
});
