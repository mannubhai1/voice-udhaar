import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import type { Entry, OrderLine } from '../../src/ledger/types';
import { findDuplicate } from '../../src/parser/parse';

const WINDOW_MS = 30 * 60_000;
const NOW = 10_000_000_000;

const lineArb = fc.record({
  menuItemId: fc.constantFrom('chai', 'samosa', 'jalebi', 'lassi'),
  quantity: fc.integer({ min: 1, max: 5 }),
});

const linesArb = fc.array(lineArb, { minLength: 1, maxLength: 4 });

function toEntry(
  lines: { menuItemId: string; quantity: number }[],
  customerId: string,
  timestamp: number,
  status: 'active' | 'deleted',
): Entry {
  const items: OrderLine[] = lines.map((l) => ({ ...l, name: l.menuItemId, unitPrice: 10 }));
  return { id: 'e1', customerId, items, amount: 10, timestamp, status };
}

describe('REQ-016', () => {
  it('Feature: voice-udhaar, Property 21: Duplicate detection window [REQ-016]', () => {
    fc.assert(
      fc.property(
        linesArb,
        fc.constantFrom('c1', 'c2'),
        fc.constantFrom('c1', 'c2'),
        fc.integer({ min: 0, max: 2 * WINDOW_MS }),
        fc.constantFrom('active' as const, 'deleted' as const),
        fc.boolean(),
        fc.boolean(),
        (lines, orderCustomer, entryCustomer, elapsed, status, perturb, shuffle) => {
          let entryLines = shuffle ? [...lines].reverse() : [...lines];
          if (perturb) {
            entryLines = entryLines.map((l, i) => (i === 0 ? { ...l, quantity: l.quantity + 1 } : l));
          }
          const entry = toEntry(entryLines, entryCustomer, NOW - elapsed, status);
          const result = findDuplicate({ customerId: orderCustomer, lines }, [entry], NOW);
          const expected =
            status === 'active' &&
            entryCustomer === orderCustomer &&
            elapsed <= WINDOW_MS &&
            !perturb;
          if (expected) {
            expect(result).toEqual({ minutes: Math.floor(elapsed / 60000) });
          } else {
            expect(result).toBeNull();
          }
        },
      ),
      { numRuns: 200 },
    );
  });
});
