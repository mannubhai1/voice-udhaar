import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { transition } from '../../src/dialogue/transition';
import type { DialogueState, MachineContext } from '../../src/dialogue/types';
import type { CustomerRef, Intent } from '../../src/parser/types';

const ITEMS = [
  { id: 'm1', name: 'Chai', price: 10, synonyms: [] },
  { id: 'm2', name: 'Samosa', price: 15, synonyms: [] },
];

interface Scenario {
  ctx: MachineContext;
  ids: string[];
  chosen: string;
  other: string;
  makeIntent: (ref: CustomerRef) => Intent;
}

const scenarioArb: fc.Arbitrary<Scenario> = fc
  .record({
    n: fc.integer({ min: 2, max: 5 }),
    pick: fc.nat(),
    kind: fc.constantFrom('add_order', 'payment', 'balance_query'),
    qty: fc.integer({ min: 1, max: 20 }),
    item: fc.integer({ min: 0, max: 1 }),
    amount: fc.integer({ min: 1, max: 5000 }),
    now: fc.nat(),
    assumed: fc.boolean(),
  })
  .map(({ n, pick, kind, qty, item, amount, now, assumed }) => {
    const ids = Array.from({ length: n }, (_, i) => `c${i}`);
    const customers = ids.map((id) => ({ id, name: `Name${id}`, synonyms: [] }));
    const m = ITEMS[item];
    const makeIntent = (customer: CustomerRef): Intent =>
      kind === 'add_order'
        ? {
            kind: 'add_order',
            customer,
            lines: [{ menuItemId: m.id, name: m.name, quantity: qty, unitPrice: m.price }],
            quantityAssumed: assumed,
          }
        : kind === 'payment'
          ? { kind: 'payment', customer, amount }
          : { kind: 'balance_query', customer };
    const ctx: MachineContext = { customers, menu: ITEMS, entries: [], payments: [], now, speaking: false };
    return { ctx, ids, chosen: ids[pick % n], other: 'zz-not-candidate', makeIntent };
  });

describe('REQ-018', () => {
  it('Feature: voice-udhaar, Property 25: Disambiguation resumes the original intent', () => {
    fc.assert(
      fc.property(scenarioArb, ({ ctx, ids, chosen, makeIntent }) => {
        // Enter disambiguating through the machine itself.
        const entered = transition(
          { name: 'idle' },
          { type: 'INTENT', intent: makeIntent({ status: 'ambiguous', candidates: ids }) },
          ctx,
        );
        expect(entered.state.name).toBe('disambiguating');

        const resumed = transition(entered.state, { type: 'CHOOSE', customerId: chosen }, ctx);
        const direct = transition(
          { name: 'idle' },
          { type: 'INTENT', intent: makeIntent({ status: 'resolved', customerId: chosen }) },
          ctx,
        );
        expect(resumed).toEqual(direct);
      }),
      { numRuns: 100 },
    );
  });

  it('Feature: voice-udhaar, Property 25: a non-candidate id repeats the question', () => {
    fc.assert(
      fc.property(scenarioArb, ({ ctx, ids, other, makeIntent }) => {
        const entered = transition(
          { name: 'idle' },
          { type: 'INTENT', intent: makeIntent({ status: 'ambiguous', candidates: ids }) },
          ctx,
        );
        const state: DialogueState = entered.state;
        const res = transition(state, { type: 'CHOOSE', customerId: other }, ctx);
        expect(res.state).toEqual(state);
        expect(res.effects).toEqual([{ type: 'speak', replyKey: 'repeatQuestion', params: {} }]);
      }),
      { numRuns: 100 },
    );
  });
});
