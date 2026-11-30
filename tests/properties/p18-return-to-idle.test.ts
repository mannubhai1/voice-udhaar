import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { transition } from '../../src/dialogue/transition';
import type {
  DialogueEvent,
  DialogueState,
  MachineContext,
  PendingAction,
} from '../../src/dialogue/types';

const ctxArb: fc.Arbitrary<MachineContext> = fc.record({
  customers: fc.constant([]),
  menu: fc.constant([]),
  entries: fc.constant([]),
  payments: fc.constant([]),
  now: fc.nat(),
  speaking: fc.boolean(),
});

const idArb = fc.string({ minLength: 1, maxLength: 8 });

const orderArb: fc.Arbitrary<PendingAction> = fc.record({
  kind: fc.constant('order' as const),
  order: fc.record({
    customerId: idArb,
    lines: fc.array(
      fc.record({ menuItemId: idArb, quantity: fc.integer({ min: 1, max: 99 }) }),
      { minLength: 1, maxLength: 4 },
    ),
  }),
  step: fc.constant('final' as const),
});

const anyPendingArb: fc.Arbitrary<PendingAction> = fc.oneof(
  orderArb,
  fc.record({
    kind: fc.constant('order' as const),
    order: fc.record({ customerId: idArb, lines: fc.constant([]) }),
    step: fc.constant('duplicate' as const),
  }),
  fc.record({
    kind: fc.constant('payment' as const),
    payment: fc.record({ customerId: idArb, amount: fc.integer({ min: 1, max: 100000 }) }),
  }),
  fc.record({ kind: fc.constant('low_confidence' as const), heard: idArb }),
);

const customerArb = fc.record({ id: idArb, name: idArb });

const waitingStateArb: fc.Arbitrary<DialogueState> = fc.oneof(
  orderArb.map((pending): DialogueState => ({ name: 'confirming', pending })),
  anyPendingArb.map((pending): DialogueState => ({ name: 'confirming', pending })),
  fc
    .tuple(anyPendingArb, fc.array(customerArb, { maxLength: 3 }))
    .map(([pending, candidates]): DialogueState => ({
      name: 'disambiguating',
      pending,
      candidates: candidates as never,
    })),
);

const noEventArb: fc.Arbitrary<DialogueEvent> = fc.constantFrom<DialogueEvent>(
  { type: 'NO' },
  { type: 'INTENT', intent: { kind: 'confirm_no' } },
);

const yesEventArb: fc.Arbitrary<DialogueEvent> = fc.constantFrom<DialogueEvent>(
  { type: 'YES' },
  { type: 'INTENT', intent: { kind: 'confirm_yes' } },
);

describe('REQ-021', () => {
  it('Feature: voice-udhaar, Property 18: [REQ-021] YES on a final order read-back saves and returns to idle', () => {
    // **Validates: Requirements 21.4, 13.3**
    fc.assert(
      fc.property(orderArb, yesEventArb, ctxArb, (pending, event, ctx) => {
        const r = transition({ name: 'confirming', pending }, event, ctx);
        expect(r.state).toEqual({ name: 'idle' });
        expect(r.state).not.toHaveProperty('pending');
        expect(r.effects.filter((e) => e.type === 'commit')).toEqual([
          { type: 'commit', action: pending },
        ]);
      }),
      { numRuns: 100 },
    );
  });

  it('Feature: voice-udhaar, Property 18: [REQ-021] NO discards the pending action and returns to idle', () => {
    // **Validates: Requirements 21.4, 13.3**
    fc.assert(
      fc.property(waitingStateArb, noEventArb, ctxArb, (state, event, ctx) => {
        const r = transition(state, event, ctx);
        expect(r.state).toEqual({ name: 'idle' });
        expect(r.state).not.toHaveProperty('pending');
        expect(r.effects.some((e) => e.type === 'commit')).toBe(false);
      }),
      { numRuns: 100 },
    );
  });
});
