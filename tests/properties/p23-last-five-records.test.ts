// @Tag("voice-udhaar") @Tag("REQ-013")
// Traceability: REQ-013 -> DES-008 -> TSK-3.3
import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { lastRecords } from '../../src/ledger/balance';
import type { Entry, Payment, RecordStatus } from '../../src/ledger/types';

const customerIds = ['c1', 'c2', 'c3'];
const status = fc.constantFrom<RecordStatus>('active', 'deleted');

/** Records with globally unique timestamps so the expected order is unambiguous. */
const scenario = fc
  .uniqueArray(fc.integer({ min: 1, max: 1_000_000 }), { minLength: 0, maxLength: 30 })
  .chain((stamps) =>
    fc.tuple(
      fc.constant(stamps),
      fc.array(fc.record({ isPayment: fc.boolean(), customerId: fc.constantFrom(...customerIds), status }), {
        minLength: stamps.length,
        maxLength: stamps.length,
      }),
      fc.constantFrom(...customerIds),
    ),
  )
  .map(([stamps, specs, target]) => {
    const entries: Entry[] = [];
    const payments: Payment[] = [];
    specs.forEach((s, i) => {
      const base = { id: `r${i}`, customerId: s.customerId, amount: 10, timestamp: stamps[i], status: s.status };
      if (s.isPayment) payments.push(base);
      else entries.push({ ...base, items: [] });
    });
    return { entries, payments, target };
  });

describe('REQ-013', () => {
  it('Feature: voice-udhaar, Property 23: last five records include payments and deleted ones (REQ-013.2)', () => {
    fc.assert(
      fc.property(scenario, ({ entries, payments, target }) => {
        const result = lastRecords(target, entries, payments);

        const mine = [...entries, ...payments].filter((r) => r.customerId === target);
        const expectedIds = mine
          .sort((a, b) => b.timestamp - a.timestamp)
          .slice(0, 5)
          .map((r) => r.id);

        expect(result.length).toBeLessThanOrEqual(5);
        expect(result.length).toBe(Math.min(5, mine.length));
        expect(result.map((r) => r.record.id)).toEqual(expectedIds);
        expect(result.every((r) => r.record.customerId === target)).toBe(true);
        for (let i = 1; i < result.length; i++) {
          expect(result[i - 1].record.timestamp).toBeGreaterThan(result[i].record.timestamp);
        }
        for (const r of result) {
          expect(r.kind).toBe(payments.includes(r.record as Payment) ? 'payment' : 'entry');
        }
      }),
      { numRuns: 200 },
    );
  });
});
