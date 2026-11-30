// TSK-034 Unit tests for error handling (REQ-018, REQ-019, REQ-020, REQ-007, REQ-025).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { meetsThreshold, transition } from '../../src/dialogue/transition';
import type { DialogueEvent, DialogueState, Effect, MachineContext } from '../../src/dialogue/types';
import { renderReply } from '../../src/lang/replies';
import { addCustomer } from '../../src/ledger/operations';
import { preloadLedger } from '../../src/ledger/preload';
import type { Ledger } from '../../src/ledger/types';
import { parse } from '../../src/parser/parse';
import type { Intent } from '../../src/parser/types';
import { SILENCE_TIMEOUT_MS, createRecognizer } from '../../src/speech/recognizer';

class FakeSR {
  static last: FakeSR | null = null;
  lang = '';
  interimResults = false;
  continuous = false;
  maxAlternatives = 1;
  onresult: ((e: unknown) => void) | null = null;
  onerror: ((e: { error: string }) => void) | null = null;
  onend: (() => void) | null = null;
  onaudiostart: (() => void) | null = null;
  stops = 0;
  constructor() {
    FakeSR.last = this;
  }
  start() {}
  stop() {
    this.stops++;
  }
  abort() {}
}

const NOW = 1_700_000_000_000;
const idle: DialogueState = { name: 'idle' };
const listening: DialogueState = { name: 'listening' };

function ctxOf(l: Ledger, over: Partial<MachineContext> = {}): MachineContext {
  return { customers: l.customers, menu: l.menu, entries: l.entries, payments: l.payments, now: NOW, speaking: false, ...over };
}

function parseIn(l: Ledger, text: string, state: DialogueState['name'] = 'idle'): Intent {
  return parse(text, { menu: l.menu, customers: l.customers, entries: l.entries, payments: l.payments, now: NOW, dialogueState: state });
}

function speaks(effects: Effect[]) {
  return effects.filter((e): e is Extract<Effect, { type: 'speak' }> => e.type === 'speak');
}

/** Parse text then feed the intent to the machine, like the app hook does. */
function say(l: Ledger, state: DialogueState, text: string) {
  const intent = parseIn(l, text, state.name);
  return { intent, ...transition(state, { type: 'INTENT', intent }, ctxOf(l)) };
}

describe('REQ-020: silence timeout (fake timers)', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('recognizer emits silence at SILENCE_TIMEOUT_MS after audio start and the machine returns listening to idle with the silence prompt', () => {
    const rec = createRecognizer({ SpeechRecognition: FakeSR });
    const l = preloadLedger();
    let state: DialogueState = transition(idle, { type: 'MIC_TAP' }, ctxOf(l)).state;
    expect(state).toEqual(listening);
    const events: DialogueEvent[] = [];
    rec.on({ silence: () => events.push({ type: 'SILENCE_TIMEOUT' }) });
    rec.start();
    FakeSR.last!.onaudiostart!();
    vi.advanceTimersByTime(SILENCE_TIMEOUT_MS - 1);
    expect(events).toEqual([]);
    vi.advanceTimersByTime(1);
    expect(events).toEqual([{ type: 'SILENCE_TIMEOUT' }]);
    const r = transition(state, events[0], ctxOf(l));
    state = r.state;
    expect(state).toEqual(idle);
    expect(r.effects).toEqual([{ type: 'speak', replyKey: 'silence', params: {} }]);
  });

  it('SILENCE_TIMEOUT outside listening does nothing', () => {
    const l = preloadLedger();
    expect(transition(idle, { type: 'SILENCE_TIMEOUT' }, ctxOf(l))).toEqual({ state: idle, effects: [] });
  });
});

describe('REQ-020: confidence rule and low-confidence confirmation', () => {
  it('0.59 fails, 0.6 passes, 0 and undefined pass', () => {
    expect(meetsThreshold(0.59)).toBe(false);
    expect(meetsThreshold(0.6)).toBe(true);
    expect(meetsThreshold(0)).toBe(true);
    expect(meetsThreshold(undefined)).toBe(true);
  });

  it('machine redispatches at 0.6, 0 and undefined, and asks to confirm at 0.59', () => {
    const l = preloadLedger();
    for (const confidence of [0.6, 0, undefined]) {
      const r = transition(listening, { type: 'FINAL_TRANSCRIPT', text: 'rohan 2 shikanji', confidence }, ctxOf(l));
      expect(r.effects).toEqual([{ type: 'redispatch', text: 'rohan 2 shikanji' }]);
    }
    const low = transition(listening, { type: 'FINAL_TRANSCRIPT', text: 'rohan 2 shikanji', confidence: 0.59 }, ctxOf(l));
    expect(low.state).toEqual({ name: 'confirming', pending: { kind: 'low_confidence', heard: 'rohan 2 shikanji' } });
    expect(low.effects).toEqual([{ type: 'speak', replyKey: 'lowConfidence', params: { text: 'rohan 2 shikanji' } }]);
  });

  it('YES on a low-confidence confirmation re-dispatches the heard text', () => {
    const l = preloadLedger();
    const low = transition(listening, { type: 'FINAL_TRANSCRIPT', text: 'rohan 2 shikanji', confidence: 0.3 }, ctxOf(l));
    const yes = transition(low.state, { type: 'YES' }, ctxOf(l));
    expect(yes.state).toEqual(idle);
    expect(yes.effects).toEqual([{ type: 'redispatch', text: 'rohan 2 shikanji' }]);
    // The redispatched text parses and reaches a read-back (nothing was written without YES).
    const after = say(l, yes.state, 'rohan 2 shikanji');
    expect(after.state.name).toBe('confirming');
  });

  it('NO on a low-confidence confirmation discards the heard text', () => {
    const l = preloadLedger();
    const low = transition(listening, { type: 'FINAL_TRANSCRIPT', text: 'rohan 2 shikanji', confidence: 0.3 }, ctxOf(l));
    const no = transition(low.state, { type: 'NO' }, ctxOf(l));
    expect(no.state).toEqual(idle);
    expect(no.effects).toEqual([{ type: 'speak', replyKey: 'rejected', params: {} }]);
  });
});

describe('REQ-018: customer disambiguation', () => {
  it('"Rohin" is ambiguous between Rohan and Rohit and the machine asks which one', () => {
    const l = preloadLedger();
    const r = say(l, idle, 'Rohin ke khate mein 2 shikanji');
    expect(r.intent).toMatchObject({ kind: 'add_order', customer: { status: 'ambiguous' } });
    expect(r.state.name).toBe('disambiguating');
    expect(speaks(r.effects)[0]).toMatchObject({ replyKey: 'disambiguate', params: { a: 'Rohan', b: 'Rohit' } });
  });

  it('CHOOSE Rohan resumes the order for Rohan', () => {
    const l = preloadLedger();
    const r = say(l, idle, 'Rohin ke khate mein 2 shikanji');
    const chosen = transition(r.state, { type: 'CHOOSE', customerId: 'cust-rohan' }, ctxOf(l));
    expect(chosen.state).toMatchObject({ name: 'confirming', pending: { kind: 'order', step: 'final', order: { customerId: 'cust-rohan' } } });
    expect(speaks(chosen.effects)[0]).toMatchObject({ replyKey: 'orderReadback', params: { customer: 'Rohan' } });
  });

  it('CHOOSE Rohit resumes the order for Rohit', () => {
    const l = preloadLedger();
    const r = say(l, idle, 'Rohin ke khate mein 2 shikanji');
    const chosen = transition(r.state, { type: 'CHOOSE', customerId: 'cust-rohit' }, ctxOf(l));
    expect(chosen.state).toMatchObject({ name: 'confirming', pending: { order: { customerId: 'cust-rohit' } } });
    expect(speaks(chosen.effects)[0]).toMatchObject({ params: { customer: 'Rohit' } });
  });

  it('exact "Rohan" resolves without disambiguation', () => {
    const l = preloadLedger();
    const r = say(l, idle, 'Rohan ke khate mein 2 shikanji');
    expect(r.intent).toMatchObject({ kind: 'add_order', customer: { status: 'resolved', customerId: 'cust-rohan' } });
    expect(r.state.name).toBe('confirming');
    expect(speaks(r.effects).map((e) => e.replyKey)).toEqual(['orderReadback']);
  });
});

describe('REQ-018: unknown customer creation and resume', () => {
  it('asks to create the customer, then adds it and resumes the original order on YES', () => {
    let l = preloadLedger();
    const r = say(l, idle, 'Amit ke khate mein 2 shikanji');
    expect(r.intent).toMatchObject({ kind: 'add_order', customer: { status: 'unknown' } });
    expect(speaks(r.effects)[0].replyKey).toBe('newCustomerPrompt');
    expect(r.state).toMatchObject({ name: 'confirming', pending: { kind: 'new_customer', name: 'Amit' } });

    const yes = transition(r.state, { type: 'YES' }, ctxOf(l));
    expect(yes.effects[0]).toMatchObject({ type: 'commit', action: { kind: 'new_customer', name: 'Amit' } });
    const action = (yes.effects[0] as Extract<Effect, { type: 'commit' }>).action;
    if (action.kind !== 'new_customer' || !action.thenResume) throw new Error('missing resume intent');

    // Same steps the app hook runs on this commit.
    l = addCustomer(l, action.name, NOW);
    const added = l.customers[l.customers.length - 1];
    const resumeIntent = { ...action.thenResume, customer: { status: 'resolved', customerId: added.id } } as Intent;
    const resumed = transition(yes.state, { type: 'INTENT', intent: resumeIntent }, ctxOf(l));
    expect(resumed.state).toMatchObject({ name: 'confirming', pending: { kind: 'order', step: 'final', order: { customerId: added.id } } });
    expect(speaks(resumed.effects)[0]).toMatchObject({ replyKey: 'orderReadback', params: { customer: 'Amit', itemsText: '2 shikanji' } });
  });
});

describe('REQ-019: missing information', () => {
  it('"2 pizza" is an unknown item and the machine lists the menu names', () => {
    const l = preloadLedger();
    const r = say(l, idle, '2 pizza');
    expect(r.intent).toMatchObject({ kind: 'unknown', reason: 'unknown_item' });
    expect(r.state).toEqual(idle);
    const menuNames = l.menu.map((m) => m.name).join(', ');
    expect(r.effects).toEqual([{ type: 'speak', replyKey: 'unknownItem', params: { menuNames } }]);
    const text = renderReply('unknownItem', { menuNames }).text;
    for (const m of l.menu) expect(text).toContain(m.name);
  });

  it('order with no customer asks for the customer and stays idle', () => {
    const l = preloadLedger();
    const r = say(l, idle, '2 shikanji');
    expect(r.intent).toMatchObject({ kind: 'add_order', customer: { status: 'missing' } });
    expect(r.state).toEqual(idle);
    expect(r.effects).toEqual([{ type: 'speak', replyKey: 'askCustomer', params: {} }]);
  });

  it('payment with no amount asks for the amount and stays idle', () => {
    const l = preloadLedger();
    const r = say(l, idle, 'Rohan ne paise diye');
    expect(r.intent).toMatchObject({ kind: 'payment', amount: null });
    expect(r.state).toEqual(idle);
    expect(r.effects).toEqual([{ type: 'speak', replyKey: 'askAmount', params: {} }]);
  });
});

describe('REQ-007: assumed quantity note', () => {
  it('"Rohan ke khate mein shikanji" assumes 1 and the read-back carries the note end to end', () => {
    const l = preloadLedger();
    const r = say(l, idle, 'Rohan ke khate mein shikanji');
    expect(r.intent).toMatchObject({ kind: 'add_order', quantityAssumed: true, lines: [{ menuItemId: 'item-shikanji', quantity: 1 }] });
    const eff = speaks(r.effects)[0];
    expect(eff).toMatchObject({ replyKey: 'orderReadback', params: { quantityAssumed: true, itemsText: '1 shikanji' } });
    const rendered = renderReply('orderReadback', eff.params as never);
    expect(rendered.text).toContain(renderReply('quantityAssumed').text);
    expect(rendered.spoken).toContain(renderReply('quantityAssumed').spoken);
  });

  it('an explicit quantity carries no note', () => {
    const l = preloadLedger();
    const r = say(l, idle, 'Rohan ke khate mein 2 shikanji');
    const eff = speaks(r.effects)[0];
    const rendered = renderReply('orderReadback', eff.params as never);
    expect(rendered.text).not.toContain(renderReply('quantityAssumed').text);
  });
});

describe('REQ-025: error handling stays within the four dialogue states', () => {
  it('every error path above ends in idle, confirming or disambiguating', () => {
    const l = preloadLedger();
    for (const t of ['2 pizza', '2 shikanji', 'Rohan ne paise diye', 'Rohin ke khate mein 2 shikanji']) {
      expect(['idle', 'confirming', 'disambiguating']).toContain(say(l, idle, t).state.name);
    }
  });
});
