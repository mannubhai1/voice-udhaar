import { describe, expect, it } from 'vitest';
import { transition } from '../../src/dialogue/transition';
import type { DialogueState, Effect, MachineContext } from '../../src/dialogue/types';
import { balance, undoTarget } from '../../src/ledger/balance';
import { softDelete } from '../../src/ledger/operations';
import { preloadLedger } from '../../src/ledger/preload';
import type { Entry, Ledger, Payment } from '../../src/ledger/types';
import { parse } from '../../src/parser/parse';
import type { ParserContext } from '../../src/parser/types';

const base = preloadLedger();

const entry = (id: string, timestamp: number, over: Partial<Entry> = {}): Entry => ({
  id,
  customerId: 'cust-rohan',
  items: [{ menuItemId: 'item-water', name: 'water', quantity: 2, unitPrice: 20 }],
  amount: 40,
  timestamp,
  status: 'active',
  ...over,
});
const payment = (id: string, timestamp: number, over: Partial<Payment> = {}): Payment => ({
  id,
  customerId: 'cust-rohan',
  amount: 10,
  timestamp,
  status: 'active',
  ...over,
});

const ledgerOf = (entries: Entry[], payments: Payment[]): Ledger => ({ ...base, entries, payments });

const mctx = (l: Ledger): MachineContext => ({
  customers: l.customers,
  menu: l.menu,
  entries: l.entries,
  payments: l.payments,
  now: 10_000,
  speaking: false,
});
const pctx = (l: Ledger): ParserContext => ({
  menu: l.menu,
  customers: l.customers,
  entries: l.entries,
  payments: l.payments,
  now: 10_000,
  dialogueState: 'idle',
});
const idle: DialogueState = { name: 'idle' };
const commits = (effects: Effect[]) => effects.filter((e) => e.type === 'commit');

describe('REQ-015', () => {
  describe('undo target', () => {
    it('[REQ-015] newest active record is a payment when it is newer than all entries', () => {
      const t = undoTarget([entry('e1', 100), entry('e2', 200)], [payment('p1', 300)]);
      expect(t?.kind).toBe('payment');
      expect(t?.record.id).toBe('p1');
    });

    it('[REQ-015] newest active record is an entry when it is newer than all payments', () => {
      const t = undoTarget([entry('e1', 100), entry('e2', 400)], [payment('p1', 300)]);
      expect(t?.kind).toBe('entry');
      expect(t?.record.id).toBe('e2');
    });

    it('[REQ-015] deleted records are skipped when choosing the target', () => {
      const t = undoTarget(
        [entry('e1', 100), entry('e2', 400, { status: 'deleted', deletedAt: 500 })],
        [payment('p1', 300, { status: 'deleted', deletedAt: 600 })],
      );
      expect(t?.record.id).toBe('e1');
    });

    it('[REQ-015] returns null when no active record exists', () => {
      expect(undoTarget([], [])).toBeNull();
      expect(undoTarget([entry('e1', 1, { status: 'deleted', deletedAt: 2 })], [])).toBeNull();
    });
  });

  describe('soft delete', () => {
    const l = ledgerOf([entry('e1', 100), entry('e2', 200)], [payment('p1', 150)]);

    it('[REQ-015] keeps the record in the list, marked deleted with deletedAt', () => {
      const next = softDelete(l, { kind: 'entry', id: 'e2' }, 999);
      expect(next.entries).toHaveLength(2);
      expect(next.entries[1]).toMatchObject({ id: 'e2', status: 'deleted', deletedAt: 999 });
    });

    it('[REQ-015] leaves all other records unchanged and does not mutate the input', () => {
      const next = softDelete(l, { kind: 'payment', id: 'p1' }, 999);
      expect(next.entries).toEqual(l.entries);
      expect(next.payments[0]).toMatchObject({ id: 'p1', status: 'deleted', deletedAt: 999 });
      expect(l.payments[0].status).toBe('active');
      expect(l.payments[0].deletedAt).toBeUndefined();
    });

    it('[REQ-015] balance excludes a deleted entry', () => {
      const next = softDelete(l, { kind: 'entry', id: 'e2' }, 999);
      expect(balance('cust-rohan', l.entries, l.payments)).toBe(70);
      expect(balance('cust-rohan', next.entries, next.payments)).toBe(30);
    });

    it('[REQ-015] balance excludes a deleted payment', () => {
      const next = softDelete(l, { kind: 'payment', id: 'p1' }, 999);
      expect(balance('cust-rohan', next.entries, next.payments)).toBe(80);
    });

    it('[REQ-015] throws for an unknown record', () => {
      expect(() => softDelete(l, { kind: 'entry', id: 'nope' }, 1)).toThrow();
    });
  });

  describe('parse', () => {
    const l = ledgerOf([entry('e1', 100)], []);

    it('[REQ-015][REQ-025] "hata do" gives undo_last', () => {
      expect(parse('hata do', pctx(l))).toEqual({ kind: 'undo_last' });
    });

    it('[REQ-015][REQ-025] "हटा दो" gives undo_last', () => {
      expect(parse('हटा दो', pctx(l))).toEqual({ kind: 'undo_last' });
    });
  });

  describe('dialogue', () => {
    const l = ledgerOf([entry('e1', 100)], [payment('p1', 300)]);
    const undo = { type: 'INTENT', intent: { kind: 'undo_last' } } as const;
    const confirming = () => transition(idle, undo, mctx(l));

    it('[REQ-015] enters confirming for the newest active record, payment read-back', () => {
      const res = confirming();
      expect(res.state).toEqual({
        name: 'confirming',
        pending: { kind: 'undo', target: { kind: 'payment', id: 'p1' } },
      });
      expect(res.effects).toEqual([
        { type: 'speak', replyKey: 'undoPaymentReadback', params: { customer: 'Rohan', amount: 10 } },
      ]);
    });

    it('[REQ-015] entry read-back lists the items and amount', () => {
      const only = ledgerOf([entry('e1', 100)], []);
      const res = transition(idle, undo, mctx(only));
      expect(res.effects).toEqual([
        {
          type: 'speak',
          replyKey: 'undoEntryReadback',
          params: { customer: 'Rohan', itemsText: '2 water', amount: 40 },
        },
      ]);
    });

    it('[REQ-015] no commit effect before YES', () => {
      expect(commits(confirming().effects)).toEqual([]);
    });

    it('[REQ-015] YES emits exactly one undo commit and returns to idle', () => {
      const res = transition(confirming().state, { type: 'YES' }, mctx(l));
      expect(res.state).toEqual({ name: 'idle' });
      expect(commits(res.effects)).toEqual([
        { type: 'commit', action: { kind: 'undo', target: { kind: 'payment', id: 'p1' } } },
      ]);
    });

    it('[REQ-015] NO cancels with no commit and returns to idle', () => {
      const res = transition(confirming().state, { type: 'NO' }, mctx(l));
      expect(res.state).toEqual({ name: 'idle' });
      expect(commits(res.effects)).toEqual([]);
    });

    it('[REQ-015] nothing to remove: speaks nothingToRemove, stays idle, no pending action', () => {
      const empty = ledgerOf([entry('e1', 1, { status: 'deleted', deletedAt: 2 })], []);
      const res = transition(idle, undo, mctx(empty));
      expect(res.state).toEqual({ name: 'idle' });
      expect(res.effects).toEqual([{ type: 'speak', replyKey: 'nothingToRemove', params: {} }]);
    });

    it('[REQ-015] undoing twice targets the next newest active record', () => {
      const after = softDelete(l, { kind: 'payment', id: 'p1' }, 500);
      const res = transition(idle, undo, mctx(after));
      expect(res.state).toMatchObject({
        name: 'confirming',
        pending: { kind: 'undo', target: { kind: 'entry', id: 'e1' } },
      });
    });
  });
});
