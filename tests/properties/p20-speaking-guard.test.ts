import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { transition } from '../../src/dialogue/transition';
import type { DialogueState, MachineContext, PendingAction } from '../../src/dialogue/types';

const pendingArb: fc.Arbitrary<PendingAction> = fc.oneof(
  fc.record({
    kind: fc.constant('order' as const),
    order: fc.record({
      customerId: fc.string(),
      lines: fc.array(
        fc.record({ menuItemId: fc.string(), quantity: fc.integer({ min: 1, max: 20 }) }),
        { maxLength: 3 },
      ),
    }),
    step: fc.constantFrom('duplicate' as const, 'final' as const),
  }),
  fc.record({
    kind: fc.constant('payment' as const),
    payment: fc.record({ customerId: fc.string(), amount: fc.integer({ min: 1, max: 100000 }) }),
  }),
  fc.record({ kind: fc.constant('low_confidence' as const), heard: fc.string() }),
);

const stateArb: fc.Arbitrary<DialogueState> = fc.oneof(
  fc.constant<DialogueState>({ name: 'idle' }),
  fc.constant<DialogueState>({ name: 'listening' }),
  pendingArb.map((pending): DialogueState => ({ name: 'confirming', pending })),
  pendingArb.map((pending): DialogueState => ({ name: 'disambiguating', pending, candidates: [] })),
);

const ctxArb: fc.Arbitrary<MachineContext> = fc.integer({ min: 0, max: 2e12 }).map((now) => ({
  customers: [],
  menu: [],
  entries: [],
  payments: [],
  now,
  speaking: true,
}));

describe('REQ-020', () => {
  it('Feature: voice-udhaar, Property 20: [REQ-020] FINAL_TRANSCRIPT is ignored while speaking, in every state', () => {
    // **Validates: Requirements 20.6**
    fc.assert(
      fc.property(
        stateArb,
        ctxArb,
        fc.string(),
        fc.option(fc.double({ noNaN: false }), { nil: undefined }),
        (state, ctx, text, confidence) => {
          const before = structuredClone(state);
          const result = transition(state, { type: 'FINAL_TRANSCRIPT', text, confidence }, ctx);
          expect(result.state).toBe(state);
          expect(result.state).toEqual(before);
          expect(result.effects).toEqual([]);
        },
      ),
      { numRuns: 200 },
    );
  });
});
