import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import type { Entry, Ledger, Payment } from '../../src/ledger/types';
import { balance, undoTarget } from '../../src/ledger/balance';
import { softDelete } from '../../src/ledger/operations';

const CUSTOMERS = ['c1', 'c2', 'c3'];

const specArb = fc.record({
  kind: fc.constantFrom('entry' as const, 'payment' as const),
  customerId: fc.constantFrom(...CUSTOMERS),
  amount: fc.integer({ min: 1, max: 10000 }),
  status: fc.constantFrom('active' as const, 'deleted' as const),
});

/** Ledger with unique, shuffled timestamps so the newest active record is unambiguous. */
const ledgerArb = fc
  .tuple(
    fc.array(specArb, { minLength: 0, maxLength: 12 }),
    fc.integer({ min: 0, max: 1_000_000 }),
  )
  .chain(([specs, base]) =>
    fc
      .shuffledSubarray(
        Array.from({ length: specs.length }, (_, i) => base + i * 7),
        { minLength: specs.length, maxLength: specs.length },
      )
      .map((timestamps): Ledger => {
        const entries: Entry[] = [];
        const payments: Payment[] = [];
        specs.forEach((s, i) => {
          const deleted = s.status === 'deleted';
          if (s.kind === 'entry') {
            entries.push({
              id: `e${i}`,
              customerId: s.customerId,
              items: [],
              amount: s.amount,
              timestamp: timestamps[i],
              status: s.status,
              ...(deleted ? { deletedAt: timestamps[i] + 1 } : {}),
            });
          } else {
            payments.push({
              id: `p${i}`,
              customerId: s.customerId,
              amount: s.amount,
              timestamp: timestamps[i],
              status: s.status,
              ...(deleted ? { deletedAt: timestamps[i] + 1 } : {}),
            });
          }
        });
        return { version: 1, customers: [], menu: [], entries, payments };
      }),
  );

describe('REQ-015', () => {
  it('Feature: voice-udhaar, Property 22: Undo targets the newest active record and soft-deletes it', () => {
    fc.assert(
      fc.property(ledgerArb, fc.integer({ min: 2_000_000, max: 3_000_000 }), (ledger, now) => {
        const active = [
          ...ledger.entries.map((record) => ({ kind: 'entry' as const, record })),
          ...ledger.payments.map((record) => ({ kind: 'payment' as const, record })),
        ].filter((r) => r.record.status === 'active');

        const target = undoTarget(ledger.entries, ledger.payments);

        if (active.length === 0) {
          expect(target).toBeNull();
          return;
        }

        const maxTs = Math.max(...active.map((r) => r.record.timestamp));
        expect(target).not.toBeNull();
        expect(target!.record.status).toBe('active');
        expect(target!.record.timestamp).toBe(maxTs);

        const snapshot = JSON.stringify(ledger);
        const before = CUSTOMERS.map((c) => balance(c, ledger.entries, ledger.payments));
        const next = softDelete(ledger, { kind: target!.kind, id: target!.record.id }, now);
        expect(JSON.stringify(ledger)).toBe(snapshot); // input not mutated

        // Not removed from lists
        expect(next.entries).toHaveLength(ledger.entries.length);
        expect(next.payments).toHaveLength(ledger.payments.length);

        const nextList = target!.kind === 'entry' ? next.entries : next.payments;
        const deleted = nextList.find((r) => r.id === target!.record.id)!;
        expect(deleted.status).toBe('deleted');
        expect(deleted.deletedAt).toBe(now);

        // All other records unchanged
        const others = (list: (Entry | Payment)[]) => list.filter((r) => r.id !== target!.record.id);
        expect(others(next.entries)).toEqual(others(ledger.entries));
        expect(others(next.payments)).toEqual(others(ledger.payments));

        // Balance of the owning customer drops the record; others unchanged
        const owner = target!.record.customerId;
        const delta = target!.kind === 'entry' ? -target!.record.amount : target!.record.amount;
        CUSTOMERS.forEach((c, i) => {
          const after = balance(c, next.entries, next.payments);
          expect(after).toBe(c === owner ? before[i] + delta : before[i]);
        });
      }),
      { numRuns: 200 },
    );
  });
});
