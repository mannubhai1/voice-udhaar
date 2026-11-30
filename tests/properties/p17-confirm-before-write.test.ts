import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { transition } from '../../src/dialogue/transition';
import type {
  DialogueEvent,
  DialogueState,
  MachineContext,
  PendingAction,
} from '../../src/dialogue/types';
import type { Intent } from '../../src/parser/types';

const ctx = (speaking: boolean): MachineContext => ({
  customers: [
    { id: 'c1', name: 'Ali', synonyms: [] },
    { id: 'c2', name: 'Bilal', synonyms: [] },
  ],
  menu: [
    { id: 'm1', name: 'chai', price: 50, synonyms: [] },
    { id: 'm2', name: 'samosa', price: 30, synonyms: [] },
  ],
  entries: [],
  payments: [],
  now: 1_700_000_000_000,
  speaking,
});

const finalOrder: PendingAction = {
  kind: 'order',
  order: { customerId: 'c1', lines: [{ menuItemId: 'm1', quantity: 2 }] },
  step: 'final',
};

const pendingArb: fc.Arbitrary<PendingAction> = fc.oneof(
  fc.constant(finalOrder),
  fc.constant<PendingAction>({ ...finalOrder, step: 'duplicate', duplicateMinutes: 3 } as PendingAction),
  fc.constant<PendingAction>({ kind: 'low_confidence', heard: 'x' }),
  fc.constant<PendingAction>({ kind: 'payment', payment: { customerId: 'c1', amount: 10 } }),
  fc.constant<PendingAction>({ kind: 'undo', target: { kind: 'entry', id: 'e1' } }),
  fc.constant<PendingAction>({ kind: 'new_customer', name: 'Zed' }),
  fc.constant<PendingAction>({ kind: 'add_menu_item', name: 'roti', price: 5 }),
);

const stateArb: fc.Arbitrary<DialogueState> = fc.oneof(
  fc.constant<DialogueState>({ name: 'idle' }),
  fc.constant<DialogueState>({ name: 'listening' }),
  pendingArb.map<DialogueState>((pending) => ({ name: 'confirming', pending })),
  pendingArb.map<DialogueState>((pending) => ({
    name: 'disambiguating',
    pending,
    candidates: [{ id: 'c1', name: 'Ali', synonyms: [] }],
  })),
);

const addOrderIntent: Intent = {
  kind: 'add_order',
  customer: { status: 'resolved', customerId: 'c1' },
  lines: [{ menuItemId: 'm1', name: 'chai', quantity: 2, unitPrice: 50 }],
  quantityAssumed: false,
};

const intentArb: fc.Arbitrary<Intent> = fc.oneof(
  fc.constant<Intent>({ kind: 'confirm_yes' }),
  fc.constant<Intent>({ kind: 'confirm_no' }),
  fc.constant(addOrderIntent),
  fc.constant<Intent>({ ...addOrderIntent, customer: { status: 'ambiguous', candidates: ['c1', 'c2'] } } as Intent),
  fc.string().map<Intent>((text) => ({ kind: 'unknown', text })),
);

const eventArb: fc.Arbitrary<DialogueEvent> = fc.oneof(
  fc.constant<DialogueEvent>({ type: 'MIC_TAP' }),
  fc.constant<DialogueEvent>({ type: 'MIC_STOP' }),
  fc.constant<DialogueEvent>({ type: 'SILENCE_TIMEOUT' }),
  fc.constant<DialogueEvent>({ type: 'YES' }),
  fc.constant<DialogueEvent>({ type: 'NO' }),
  fc.string().chain((text) =>
    fc.oneof(
      fc.constant<DialogueEvent>({ type: 'FINAL_TRANSCRIPT', text }),
      fc.constant<DialogueEvent>({ type: 'TYPED_TEXT', text }),
    ),
  ),
  fc.constantFrom<DialogueEvent>({ type: 'CHOOSE', customerId: 'c1' }, { type: 'CHOOSE', customerId: 'c2' }),
  intentArb.map<DialogueEvent>((intent) => ({ type: 'INTENT', intent })),
);

/** Oracle: the only commit path is YES (event or confirm_yes intent) on confirming(order, final) or confirming(payment), confirming(undo), confirming(new_customer) or confirming(add_menu_item). */
function mayCommit(state: DialogueState, event: DialogueEvent): boolean {
  const isYes = event.type === 'YES' || (event.type === 'INTENT' && event.intent.kind === 'confirm_yes');
  return (
    isYes &&
    state.name === 'confirming' &&
    ((state.pending.kind === 'order' && state.pending.step === 'final') || state.pending.kind === 'payment' || state.pending.kind === 'undo' || state.pending.kind === 'new_customer' || state.pending.kind === 'add_menu_item')
  );
}

const hasCommit = (effects: { type: string }[]) => effects.some((e) => e.type === 'commit');

describe('REQ-012', () => {
  it('Feature: voice-udhaar, Property 17: [REQ-012] commit is emitted only from YES on a final pending order', () => {
    // **Validates: Requirements 12.3, 12.4, 12.5, 10.4, 16.3, 16.4, 17.3**
    fc.assert(
      fc.property(
        stateArb,
        fc.array(eventArb, { maxLength: 15 }),
        fc.boolean(),
        (start, events, speaking) => {
          const c = ctx(speaking);
          let state = start;
          for (const ev of events) {
            const r = transition(state, ev, c);
            const allowed = mayCommit(state, ev);
            expect(hasCommit(r.effects)).toBe(allowed);
            if (allowed) {
              expect(r.state).toEqual({ name: 'idle' });
              expect(r.effects[0]).toEqual({ type: 'commit', action: (state as { pending: PendingAction }).pending });
            }
            state = r.state;
          }
        },
      ),
      { numRuns: 200 },
    );
  });

  it('Feature: voice-udhaar, Property 17: [REQ-012] sequences without YES on a final order never commit', () => {
    // **Validates: Requirements 12.3, 12.4, 12.5, 10.4, 16.3, 16.4, 17.3**
    const noYes = eventArb.filter(
      (e) => e.type !== 'YES' && !(e.type === 'INTENT' && e.intent.kind === 'confirm_yes'),
    );
    fc.assert(
      fc.property(stateArb, fc.array(noYes, { maxLength: 15 }), fc.boolean(), (start, events, speaking) => {
        const c = ctx(speaking);
        let state = start;
        for (const ev of events) {
          const r = transition(state, ev, c);
          expect(hasCommit(r.effects)).toBe(false);
          state = r.state;
        }
      }),
      { numRuns: 200 },
    );
  });

  it('Feature: voice-udhaar, Property 17: [REQ-012] NO discards the pending action, replies rejected, no commit, idle', () => {
    // **Validates: Requirements 12.3, 12.4, 12.5, 10.4, 16.3, 16.4, 17.3**
    const noEvent = fc.constantFrom<DialogueEvent>(
      { type: 'NO' },
      { type: 'INTENT', intent: { kind: 'confirm_no' } },
    );
    const waitingArb = stateArb.filter((s) => s.name === 'confirming' || s.name === 'disambiguating');
    fc.assert(
      fc.property(waitingArb, noEvent, fc.boolean(), (state, ev, speaking) => {
        const r = transition(state, ev, ctx(speaking));
        expect(r.state).toEqual({ name: 'idle' });
        expect(hasCommit(r.effects)).toBe(false);
        expect(r.effects).toEqual([{ type: 'speak', replyKey: 'rejected', params: {} }]);
      }),
      { numRuns: 100 },
    );
  });

  it('Feature: voice-udhaar, Property 17: [REQ-012] a resolved order reaches commit only via read-back then YES', () => {
    // **Validates: Requirements 12.3, 12.4, 12.5, 10.4, 16.3, 16.4, 17.3**
    fc.assert(
      fc.property(fc.boolean(), (yes) => {
        const c = ctx(false);
        const read = transition({ name: 'idle' }, { type: 'INTENT', intent: addOrderIntent }, c);
        expect(hasCommit(read.effects)).toBe(false);
        expect(read.state.name).toBe('confirming');
        const done = transition(read.state, yes ? { type: 'YES' } : { type: 'NO' }, c);
        expect(hasCommit(done.effects)).toBe(yes);
        expect(done.state).toEqual({ name: 'idle' });
      }),
      { numRuns: 100 },
    );
  });
});
