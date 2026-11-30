// @Tag("voice-udhaar") @Tag("REQ-003")
// Traceability: REQ-003 -> DES-003 -> TSK-4.3
import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { balance } from '../../src/ledger/balance';
import { commitPayment } from '../../src/ledger/operations';
import type { Entry, Ledger, Payment, RecordStatus } from '../../src/ledger/types';

const CUSTOMERS = ['c1', 'c2', 'c3'];
const status = fc.constantFrom<RecordStatus>('active', 'deleted');
const amount = fc.integer({ min: 1, max: 100_000 });
const cust = fc.constantFrom(...CUSTOMERS);

const entries = fc
  .array(fc.record({ customerId: cust, amount, status, timestamp: fc.nat() }), { maxLength: 20 })
  .map((xs): Entry[] => xs.map((x, i) => ({ id: `e${i}`, items: [], ...x })));
const payments = fc
  .array(fc.record({ customerId: cust, amount, status, timestamp: fc.nat() }), { maxLength: 20 })
  .map((xs): Payment[] => xs.map((x, i) => ({ id: `p${i}`, ...x })));

const mkLedger = (es: Entry[], ps: Payment[]): Ledger => ({
  version: 1,
  customers: CUSTOMERS.map((id) => ({ id, name: id, synonyms: [] })),
  menu: [],
  entries: es,
  payments: ps,
});

describe('REQ-003', () => {
  it('Feature: voice-udhaar, Property 3: balance equals active entries minus active payments', () => {
    fc.assert(
      fc.property(entries, payments, cust, (es, ps, c) => {
        const owed = es.filter((e) => e.customerId === c && e.status === 'active').reduce((s, e) => s + e.amount, 0);
        const paid = ps.filter((p) => p.customerId === c && p.status === 'active').reduce((s, p) => s + p.amount, 0);
        expect(balance(c, es, ps)).toBe(owed - paid);
      }),
      { numRuns: 100 },
    );
  });

  it('Feature: voice-udhaar, Property 3: marking a record deleted changes balance by its signed amount', () => {
    fc.assert(
      fc.property(entries, payments, fc.nat(), fc.boolean(), (es, ps, idx, pickEntry) => {
        const isEntry = pickEntry && es.length > 0 || ps.length === 0;
        const list = isEntry ? es : ps;
        fc.pre(list.length > 0);
        const target = list[idx % list.length];
        fc.pre(target.status === 'active');
        const before = balance(target.customerId, es, ps);
        const es2 = isEntry ? es.map((e) => (e === target ? { ...e, status: 'deleted' as const } : e)) : es;
        const ps2 = isEntry ? ps : ps.map((p) => (p === target ? { ...p, status: 'deleted' as const } : p));
        const after = balance(target.customerId, es2, ps2);
        expect(after - before).toBe(isEntry ? -target.amount : target.amount);
      }),
      { numRuns: 100 },
    );
  });

  it('Feature: voice-udhaar, Property 3: confirming a payment of amount a reduces balance by a', () => {
    fc.assert(
      fc.property(entries, payments, cust, amount, (es, ps, c, a) => {
        const ledger = mkLedger(es, ps);
        const before = balance(c, ledger.entries, ledger.payments);
        const next = commitPayment(ledger, { customerId: c, amount: a }, 1000);
        expect(balance(c, next.entries, next.payments)).toBe(before - a);
      }),
      { numRuns: 100 },
    );
  });
});
