import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { transition } from '../../src/dialogue/transition';
import type {
  DialogueEvent,
  DialogueState,
  MachineContext,
  PendingAction,
} from '../../src/dialogue/types';
import type { Customer } from '../../src/ledger/types';

const ctx: MachineContext = {
  customers: [],
  menu: [],
  entries: [],
  payments: [],
  now: 1_700_000_000_000,
  speaking: false,
};

const candidates: Customer[] = [
  { id: 'c-1', name: 'Ramesh' } as Customer,
  { id: 'c-2', name: 'Ramesh Kumar' } as Customer,
];

const pendingArb: fc.Arbitrary<PendingAction> = fc.oneof(
  fc.record({
    kind: fc.constant('order' as const),
    order: fc.constant({ customerId: 'c-1', lines: [{ menuItemId: 'm-1', quantity: 1 }] }),
    step: fc.constantFrom('duplicate' as const, 'final' as const),
  }),
  fc.record({
    kind: fc.constant('payment' as const),
    payment: fc.record({ customerId: fc.constant('c-1'), amount: fc.integer({ min: 1, max: 10000 }) }),
  }),
  fc.record({ kind: fc.constant('low_confidence' as const), heard: fc.string() }),
) as fc.Arbitrary<PendingAction>;

const waitingStateArb: fc.Arbitrary<DialogueState> = fc.oneof(
  pendingArb.map((pending): DialogueState => ({ name: 'confirming', pending })),
  pendingArb.map((pending): DialogueState => ({ name: 'disambiguating', pending, candidates })),
);

// Anything that is not yes, no, a valid candidate choice, cancel or mic control.
const offScriptArb: fc.Arbitrary<DialogueEvent> = fc.oneof(
  fc.string().map((text): DialogueEvent => ({ type: 'FINAL_TRANSCRIPT', text })),
  fc.string().map((text): DialogueEvent => ({ type: 'TYPED_TEXT', text })),
  fc
    .string()
    .filter((id) => !candidates.some((c) => c.id === id))
    .map((customerId): DialogueEvent => ({ type: 'CHOOSE', customerId })),
  fc.string().map((text): DialogueEvent => ({ type: 'INTENT', intent: { kind: 'unknown', text } })),
  fc.constant<DialogueEvent>({
    type: 'INTENT',
    intent: {
      kind: 'add_order',
      customer: { status: 'missing' },
      lines: [],
      quantityAssumed: false,
    },
  }),
);

describe('REQ-021', () => {
  it('Feature: voice-udhaar, Property 19: [REQ-021] off-script input in confirming or disambiguating repeats the question', () => {
    // **Validates: Requirements 21.5**
    fc.assert(
      fc.property(waitingStateArb, offScriptArb, (state, event) => {
        const result = transition(state, event, ctx);
        expect(result.state).toEqual(state);
        expect(result.effects).toEqual([{ type: 'speak', replyKey: 'repeatQuestion', params: {} }]);
      }),
      { numRuns: 200 },
    );
  });
});
