import { describe, expect, it } from 'vitest';
import { transition } from '../../src/dialogue/transition';
import type { DialogueState, Effect, MachineContext } from '../../src/dialogue/types';
import { renderReply } from '../../src/lang/replies';
import { preloadLedger } from '../../src/ledger/preload';
import type { Entry } from '../../src/ledger/types';
import { findDuplicate } from '../../src/parser/parse';
import type { AddOrderIntent } from '../../src/parser/types';

const base = preloadLedger();
const MIN = 60_000;
const NOW = 10_000_000;
const lines = [{ menuItemId: 'item-water', quantity: 2 }];

const entry = (minutesAgo: number, over: Partial<Entry> = {}): Entry => ({
  id: 'e1',
  customerId: 'cust-rohan',
  items: [{ menuItemId: 'item-water', name: 'water', quantity: 2, unitPrice: 20 }],
  amount: 40,
  timestamp: NOW - minutesAgo * MIN,
  status: 'active',
  ...over,
});

const order = { customerId: 'cust-rohan', lines };

const mctx = (entries: Entry[]): MachineContext => ({
  customers: base.customers,
  menu: base.menu,
  entries,
  payments: [],
  now: NOW,
  speaking: false,
});

const idle: DialogueState = { name: 'idle' };
const commits = (effects: Effect[]) => effects.filter((e) => e.type === 'commit');

function intentFor(entries: Entry[]): AddOrderIntent {
  const dup = findDuplicate(order, entries, NOW);
  const intent: AddOrderIntent = {
    kind: 'add_order',
    customer: { status: 'resolved', customerId: 'cust-rohan' },
    lines: [{ menuItemId: 'item-water', name: 'water', quantity: 2, unitPrice: 20 }],
    quantityAssumed: false,
  };
  if (dup) intent.duplicate = dup;
  return intent;
}

describe('REQ-016', () => {
  describe('duplicate window', () => {
    it('[REQ-016] 12 minutes ago is flagged with minutes = 12', () => {
      expect(findDuplicate(order, [entry(12)], NOW)).toEqual({ minutes: 12 });
    });
    it('[REQ-016] 29 minutes ago is flagged', () => {
      expect(findDuplicate(order, [entry(29)], NOW)).toEqual({ minutes: 29 });
    });
    it('[REQ-016] exactly 30 minutes ago is flagged', () => {
      expect(findDuplicate(order, [entry(30)], NOW)).toEqual({ minutes: 30 });
    });
    it('[REQ-016] 31 minutes ago is not flagged', () => {
      expect(findDuplicate(order, [entry(31)], NOW)).toBeNull();
    });
    it('[REQ-016] a deleted Entry is not flagged', () => {
      expect(findDuplicate(order, [entry(12, { status: 'deleted', deletedAt: NOW })], NOW)).toBeNull();
    });
    it('[REQ-016] a different quantity is not flagged', () => {
      const e = entry(12, { items: [{ menuItemId: 'item-water', name: 'water', quantity: 3, unitPrice: 20 }] });
      expect(findDuplicate(order, [e], NOW)).toBeNull();
    });
    it('[REQ-016] a different customer is not flagged', () => {
      expect(findDuplicate(order, [entry(12, { customerId: 'cust-aman' })], NOW)).toBeNull();
    });
  });

  describe('warning and confirmation', () => {
    it('[REQ-016] warning speaks the exact text with customer and minutes', () => {
      const r = transition(idle, { type: 'INTENT', intent: intentFor([entry(12)]) }, mctx([entry(12)]));
      expect(r.state).toMatchObject({ name: 'confirming', pending: { kind: 'order', step: 'duplicate' } });
      const spoken = r.effects.find((e) => e.type === 'speak');
      expect(spoken).toMatchObject({ replyKey: 'duplicateWarning', params: { customer: 'Rohan', minutes: 12 } });
      const text = renderReply('duplicateWarning', { customer: 'Rohan', minutes: 12 });
      expect(text.text).toBe('You added this same order for Rohan 12 minutes ago. Add it again?');
      expect(text.spoken).toBe(text.text);
    });

    it('[REQ-016] YES continues to the final read-back without committing', () => {
      const entries = [entry(12)];
      const warned = transition(idle, { type: 'INTENT', intent: intentFor(entries) }, mctx(entries));
      const r = transition(warned.state, { type: 'YES' }, mctx(entries));
      expect(r.state).toMatchObject({ name: 'confirming', pending: { kind: 'order', step: 'final' } });
      expect(commits(r.effects)).toHaveLength(0);
      expect(r.effects.find((e) => e.type === 'speak')).toMatchObject({ replyKey: 'orderReadback' });
    });

    it('[REQ-016][REQ-025] NO returns to idle and adds nothing', () => {
      const entries = [entry(12)];
      const warned = transition(idle, { type: 'INTENT', intent: intentFor(entries) }, mctx(entries));
      const r = transition(warned.state, { type: 'NO' }, mctx(entries));
      expect(r.state).toEqual({ name: 'idle' });
      expect(commits(r.effects)).toHaveLength(0);
      expect(entries).toHaveLength(1);
    });

    it('[REQ-016] no warning is shown when the match is outside the window', () => {
      const entries = [entry(31)];
      const r = transition(idle, { type: 'INTENT', intent: intentFor(entries) }, mctx(entries));
      expect(r.state).toMatchObject({ name: 'confirming', pending: { step: 'final' } });
    });
  });
});
