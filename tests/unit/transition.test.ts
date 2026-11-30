import { describe, expect, it } from 'vitest';
import { CONFIDENCE_THRESHOLD, meetsThreshold, transition } from '../../src/dialogue/transition';
import type { DialogueState, MachineContext, PendingAction } from '../../src/dialogue/types';
import { preloadLedger } from '../../src/ledger/preload';
import type { AddOrderIntent } from '../../src/parser/types';

const l = preloadLedger();
const ctx = (over: Partial<MachineContext> = {}): MachineContext => ({
  customers: l.customers,
  menu: l.menu,
  entries: [],
  payments: [],
  now: 1000,
  speaking: false,
  ...over,
});
const idle: DialogueState = { name: 'idle' };
const listening: DialogueState = { name: 'listening' };
const finalOrder: PendingAction = {
  kind: 'order',
  order: { customerId: 'cust-rohan', lines: [{ menuItemId: 'item-water', quantity: 1 }] },
  step: 'final',
};
const confirming: DialogueState = { name: 'confirming', pending: finalOrder };
const dupConfirming: DialogueState = {
  name: 'confirming',
  pending: { ...finalOrder, step: 'duplicate', duplicateMinutes: 3 } as PendingAction,
};
const disamb: DialogueState = {
  name: 'disambiguating',
  pending: finalOrder,
  candidates: [l.customers[0], l.customers[1]],
};
const addOrder = (over: Partial<AddOrderIntent> = {}): AddOrderIntent => ({
  kind: 'add_order',
  customer: { status: 'resolved', customerId: 'cust-rohan' },
  lines: [{ menuItemId: 'item-shikanji', name: 'bogus', quantity: 2, unitPrice: 1 }],
  quantityAssumed: false,
  ...over,
});
const repeat = [{ type: 'speak', replyKey: 'repeatQuestion', params: {} }];

describe('REQ-021', () => {
  it('[REQ-021] idle MIC_TAP -> listening + startListening', () => {
    expect(transition(idle, { type: 'MIC_TAP' }, ctx())).toEqual({
      state: listening,
      effects: [{ type: 'startListening' }],
    });
  });

  it('[REQ-021] listening MIC_TAP / MIC_STOP -> idle + stopListening', () => {
    for (const type of ['MIC_TAP', 'MIC_STOP'] as const) {
      expect(transition(listening, { type }, ctx())).toEqual({
        state: idle,
        effects: [{ type: 'stopListening' }],
      });
    }
  });

  it('[REQ-021] listening SILENCE_TIMEOUT -> idle + silence prompt', () => {
    expect(transition(listening, { type: 'SILENCE_TIMEOUT' }, ctx())).toEqual({
      state: idle,
      effects: [{ type: 'speak', replyKey: 'silence', params: {} }],
    });
  });

  it('[REQ-021] idle/listening add_order resolved -> confirming(order, final) with read-back', () => {
    for (const from of [idle, listening]) {
      const r = transition(from, { type: 'INTENT', intent: addOrder() }, ctx());
      expect(r.state).toEqual({
        name: 'confirming',
        pending: {
          kind: 'order',
          order: { customerId: 'cust-rohan', lines: [{ menuItemId: 'item-shikanji', quantity: 2 }] },
          step: 'final',
          quantityAssumed: false,
        },
      });
      expect(r.effects).toEqual([
        {
          type: 'speak',
          replyKey: 'orderReadback',
          params: { customer: 'Rohan', itemsText: '2 shikanji', amount: 60, balance: 60, quantityAssumed: false },
        },
      ]);
    }
  });

  it('[REQ-021] read-back uses stored menu prices and includes prior balance', () => {
    const entries = [
      { id: 'e', customerId: 'cust-rohan', items: [], amount: 100, timestamp: 1, status: 'active' as const },
    ];
    const r = transition(idle, { type: 'INTENT', intent: addOrder({ quantityAssumed: true }) }, ctx({ entries }));
    expect(r.effects[0]).toMatchObject({ params: { amount: 60, balance: 160, quantityAssumed: true } });
  });

  it('[REQ-019] add_order with missing customer asks for the customer name and stays idle', () => {
    const r = transition(idle, { type: 'INTENT', intent: addOrder({ customer: { status: 'missing' } }) }, ctx());
    expect(r).toEqual({ state: idle, effects: [{ type: 'speak', replyKey: 'askCustomer', params: {} }] });
  });
  it('[REQ-019] unknown_item speaks the menu names and stays idle', () => {
    const intent = { kind: 'unknown' as const, text: '2 pizza', reason: 'unknown_item' as const, unmatched: 'pizza' };
    const c = ctx();
    const r = transition(idle, { type: 'INTENT', intent }, c);
    expect(r.state).toEqual(idle);
    expect(r.effects).toEqual([
      { type: 'speak', replyKey: 'unknownItem', params: { menuNames: c.menu.map((m) => m.name).join(', ') } },
    ]);
  });
  it('[REQ-019] payment without amount asks for the amount; without customer asks the customer', () => {
    const noAmt = { kind: 'payment' as const, customer: { status: 'resolved' as const, customerId: 'cust-rohan' }, amount: null };
    expect(transition(idle, { type: 'INTENT', intent: noAmt }, ctx()).effects).toEqual([
      { type: 'speak', replyKey: 'askAmount', params: {} },
    ]);
    const noCust = { kind: 'payment' as const, customer: { status: 'missing' as const }, amount: 50 };
    expect(transition(idle, { type: 'INTENT', intent: noCust }, ctx()).effects).toEqual([
      { type: 'speak', replyKey: 'askCustomer', params: {} },
    ]);
  });
  it('[REQ-021] add_order with unresolved customer, no lines or unknown ids stays put', () => {
    const bad = [
      addOrder({ lines: [] }),
      addOrder({ customer: { status: 'resolved', customerId: 'ghost' } }),
      addOrder({ lines: [{ menuItemId: 'ghost', name: 'x', quantity: 1, unitPrice: 1 }] }),
    ];
    for (const intent of bad) {
      expect(transition(idle, { type: 'INTENT', intent }, ctx())).toEqual({ state: idle, effects: [] });
    }
  });

  it('[REQ-021] confirming(order, final) + YES -> commit + chime, idle', () => {
    for (const ev of [{ type: 'YES' as const }, { type: 'INTENT' as const, intent: { kind: 'confirm_yes' as const } }]) {
      expect(transition(confirming, ev, ctx())).toEqual({
        state: idle,
        effects: [{ type: 'commit', action: finalOrder }, { type: 'chime' }],
      });
    }
  });

  it('[REQ-016] YES on a duplicate warning never commits and moves to the final read-back', () => {
    const r = transition(dupConfirming, { type: 'YES' }, ctx());
    expect(r.effects.some((e) => e.type === 'commit')).toBe(false);
    expect(r.state).toMatchObject({ name: 'confirming', pending: { kind: 'order', step: 'final' } });
    expect(r.effects).toHaveLength(1);
    expect(r.effects[0]).toMatchObject({ type: 'speak', replyKey: 'orderReadback' });
  });
  it('[REQ-016] add_order with duplicate speaks the warning in confirming(order, duplicate)', () => {
    const r = transition(idle, { type: 'INTENT', intent: addOrder({ duplicate: { minutes: 12 } }) }, ctx());
    expect(r.state).toMatchObject({ name: 'confirming', pending: { step: 'duplicate', duplicateMinutes: 12 } });
    expect(r.effects).toEqual([
      { type: 'speak', replyKey: 'duplicateWarning', params: { customer: 'Rohan', minutes: 12 } },
    ]);
  });

  it('[REQ-021] YES in non-final pending kinds and disambiguating never commits', () => {
    const r = transition(disamb, { type: 'YES' }, ctx());
    expect(r.effects.some((e) => e.type === 'commit')).toBe(false);
    expect(r.state).toBe(disamb);
  });
  it('[REQ-020] low confidence in idle/listening enters confirming(low_confidence) and speaks lowConfidence', () => {
    for (const s of [idle, listening]) {
      const r = transition(s, { type: 'FINAL_TRANSCRIPT', text: 'rohan chai', confidence: 0.59 }, ctx());
      expect(r.state).toEqual({ name: 'confirming', pending: { kind: 'low_confidence', heard: 'rohan chai' } });
      expect(r.effects).toEqual([{ type: 'speak', replyKey: 'lowConfidence', params: { text: 'rohan chai' } }]);
    }
  });
  it('[REQ-020] confidence 0.6, 0, undefined and NaN pass through for parsing', () => {
    for (const confidence of [0.6, 0, undefined, NaN]) {
      const r = transition(idle, { type: 'FINAL_TRANSCRIPT', text: 'rohan chai', confidence }, ctx());
      expect(r.state).toBe(idle);
      expect(r.effects).toEqual([{ type: 'redispatch', text: 'rohan chai' }]);
    }
  });
  it('[REQ-020] YES on low_confidence returns to idle and redispatches the heard text; no commit', () => {
    const lowConf: DialogueState = { name: 'confirming', pending: { kind: 'low_confidence', heard: 'x' } };
    const r = transition(lowConf, { type: 'YES' }, ctx());
    expect(r.state).toEqual(idle);
    expect(r.effects).toEqual([{ type: 'redispatch', text: 'x' }]);
  });
  it('[REQ-020] NO on low_confidence discards the text and returns to idle', () => {
    const lowConf: DialogueState = { name: 'confirming', pending: { kind: 'low_confidence', heard: 'x' } };
    const r = transition(lowConf, { type: 'NO' }, ctx());
    expect(r.state).toEqual(idle);
    expect(r.effects.some((e) => e.type === 'redispatch' || e.type === 'commit')).toBe(false);
  });

  it('[REQ-021] NO / confirm_no in confirming or disambiguating -> idle + rejected, no commit', () => {
    for (const s of [confirming, dupConfirming, disamb]) {
      for (const ev of [{ type: 'NO' as const }, { type: 'INTENT' as const, intent: { kind: 'confirm_no' as const } }]) {
        expect(transition(s, ev, ctx())).toEqual({
          state: idle,
          effects: [{ type: 'speak', replyKey: 'rejected', params: {} }],
        });
      }
    }
  });

  it('[REQ-021] YES/NO in idle and listening are ignored', () => {
    for (const s of [idle, listening]) {
      for (const type of ['YES', 'NO'] as const) {
        expect(transition(s, { type }, ctx())).toEqual({ state: s, effects: [] });
      }
    }
  });

  it('[REQ-021] off-script input in confirming/disambiguating repeats the question', () => {
    const events = [
      { type: 'TYPED_TEXT' as const, text: 'blah' },
      { type: 'FINAL_TRANSCRIPT' as const, text: 'blah' },
      { type: 'CHOOSE' as const, customerId: 'cust-rohan' },
      { type: 'INTENT' as const, intent: { kind: 'unknown' as const, text: 'blah' } },
      { type: 'INTENT' as const, intent: addOrder() },
    ];
    for (const s of [confirming, disamb]) {
      for (const ev of events) {
        const r = transition(s, ev, ctx());
        expect(r.state).toBe(s);
        expect(r.effects).toEqual(repeat);
      }
    }
  });

  it('[REQ-021] mic events do not disturb confirming/disambiguating', () => {
    for (const s of [confirming, disamb]) {
      for (const type of ['MIC_TAP', 'MIC_STOP', 'SILENCE_TIMEOUT'] as const) {
        expect(transition(s, { type }, ctx())).toEqual({ state: s, effects: [] });
      }
    }
  });

  it('[REQ-021] transition is pure: input state and ctx are not mutated', () => {
    const before = JSON.stringify([confirming, ctx()]);
    transition(confirming, { type: 'YES' }, ctx());
    expect(JSON.stringify([confirming, ctx()])).toBe(before);
  });
});

describe('REQ-020', () => {
  it('[REQ-020] FINAL_TRANSCRIPT while speaking is ignored in every state', () => {
    for (const s of [idle, listening, confirming, disamb]) {
      expect(
        transition(s, { type: 'FINAL_TRANSCRIPT', text: 'hello', confidence: 0.9 }, ctx({ speaking: true })),
      ).toEqual({ state: s, effects: [] });
    }
  });

  it('[REQ-020] speaking guard applies only to final transcripts', () => {
    const r = transition(idle, { type: 'MIC_TAP' }, ctx({ speaking: true }));
    expect(r.state).toEqual(listening);
  });

  it('[REQ-020] confidence rule: undefined, 0 and NaN meet the threshold', () => {
    expect(CONFIDENCE_THRESHOLD).toBe(0.6);
    expect(meetsThreshold(undefined)).toBe(true);
    expect(meetsThreshold(0)).toBe(true);
    expect(meetsThreshold(NaN)).toBe(true);
  });

  it('[REQ-020] confidence rule: otherwise c >= 0.6', () => {
    expect(meetsThreshold(0.6)).toBe(true);
    expect(meetsThreshold(0.95)).toBe(true);
    expect(meetsThreshold(1)).toBe(true);
    expect(meetsThreshold(0.59)).toBe(false);
    expect(meetsThreshold(0.01)).toBe(false);
  });
});

describe('REQ-025', () => {
  it('[REQ-025] machine only uses the four state names', () => {
    const names = new Set<string>();
    for (const s of [idle, listening, confirming, disamb]) {
      for (const ev of [{ type: 'MIC_TAP' as const }, { type: 'YES' as const }, { type: 'NO' as const }]) {
        names.add(transition(s, ev, ctx()).state.name);
      }
    }
    for (const n of names) expect(['idle', 'listening', 'confirming', 'disambiguating']).toContain(n);
  });
});
