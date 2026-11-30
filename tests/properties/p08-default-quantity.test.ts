// @Tag("voice-udhaar") @Tag("REQ-007")
// Traceability: REQ-007 -> DES-006 -> TSK-1.15
import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { parse } from '../../src/parser/parse';
import { preloadLedger } from '../../src/ledger/preload';
import type { ParserContext } from '../../src/parser/types';

const L = preloadLedger();
const ctx: ParserContext = {
  menu: L.menu,
  customers: L.customers,
  entries: [],
  payments: [],
  now: 1_700_000_000_000,
  dialogueState: 'idle',
};

const customer = fc.constantFrom('Rohan', 'Rohit', 'Aman', 'Priya', 'Sharma ji');
// Distinct menu items so each line maps to one menu id.
const itemSubset = fc.shuffledSubarray(
  L.menu.map((m) => m.name),
  { minLength: 1, maxLength: L.menu.length },
);
const qtyWord = fc.constantFrom('2', '3', '5', '10', 'do', 'teen', 'paanch');

describe('REQ-007', () => {
  it('Feature: voice-udhaar, Property 8: items without quantity default to 1 and set quantityAssumed (REQ-007.6)', () => {
    fc.assert(
      fc.property(customer, itemSubset, (cust, items) => {
        const text = `${cust} ke naam pe ${items.join(' aur ')} add karo`;
        const i = parse(text, ctx);
        expect(i.kind).toBe('add_order');
        if (i.kind !== 'add_order') return;
        expect(i.lines.length).toBe(items.length);
        expect(i.lines.every((l) => l.quantity === 1)).toBe(true);
        expect(i.quantityAssumed).toBe(true);
      }),
      { numRuns: 100 },
    );
  });

  it('Feature: voice-udhaar, Property 8: all lines with explicit quantity give quantityAssumed false (REQ-007.6)', () => {
    fc.assert(
      fc.property(
        customer,
        fc
          .shuffledSubarray(
            L.menu.map((m) => m.name),
            { minLength: 1, maxLength: L.menu.length },
          )
          .chain((items) => fc.tuple(fc.constant(items), fc.array(qtyWord, { minLength: items.length, maxLength: items.length }))),
        (cust, [items, qtys]) => {
          const text = `${cust} ke naam pe ${items.map((n, k) => `${qtys[k]} ${n}`).join(' aur ')} add karo`;
          const i = parse(text, ctx);
          expect(i.kind).toBe('add_order');
          if (i.kind !== 'add_order') return;
          expect(i.lines.length).toBe(items.length);
          expect(i.quantityAssumed).toBe(false);
        },
      ),
      { numRuns: 100 },
    );
  });

  it('Feature: voice-udhaar, Property 8: mixed order defaults only missing lines to 1 and sets the flag (REQ-007.6)', () => {
    fc.assert(
      fc.property(customer, fc.integer({ min: 2, max: 9 }), (cust, n) => {
        const text = `${cust} ke naam pe ${n} shikanji aur sandwich add karo`;
        const i = parse(text, ctx);
        expect(i.kind).toBe('add_order');
        if (i.kind !== 'add_order') return;
        expect(i.lines.map((l) => l.quantity)).toEqual([n, 1]);
        expect(i.quantityAssumed).toBe(true);
      }),
      { numRuns: 100 },
    );
  });
});
