import { describe, expect, it } from 'vitest';
import { transition } from '../../src/dialogue/transition';
import type { DialogueState, MachineContext } from '../../src/dialogue/types';
import { balance, lastRecords } from '../../src/ledger/balance';
import { preloadLedger } from '../../src/ledger/preload';
import type { Entry, Payment } from '../../src/ledger/types';
import { parse } from '../../src/parser/parse';
import type { ParserContext } from '../../src/parser/types';

const L = preloadLedger();

const entry = (id: string, customerId: string, amount: number, timestamp: number, status: Entry['status'] = 'active'): Entry => ({
  id,
  customerId,
  items: [{ menuItemId: 'item-water', name: 'water', quantity: 1, unitPrice: amount }],
  amount,
  timestamp,
  status,
});
const payment = (id: string, customerId: string, amount: number, timestamp: number, status: Payment['status'] = 'active'): Payment => ({
  id,
  customerId,
  amount,
  timestamp,
  status,
});

// Rohan: 7 records. Deleted entry e3 and deleted payment p2 are still listed but not counted.
const entries: Entry[] = [
  entry('e1', 'cust-rohan', 100, 1000),
  entry('e2', 'cust-rohan', 50, 2000),
  entry('e3', 'cust-rohan', 999, 3000, 'deleted'),
  entry('e4', 'cust-rohan', 30, 5000),
  entry('e5', 'cust-rohan', 20, 7000),
  entry('o1', 'cust-aman', 60, 4000),
];
const payments: Payment[] = [
  payment('p1', 'cust-rohan', 40, 2500),
  payment('p2', 'cust-rohan', 500, 6000, 'deleted'),
  payment('p3', 'cust-aman', 10, 4500),
];

const pctx = (over: Partial<ParserContext> = {}): ParserContext => ({
  menu: L.menu,
  customers: L.customers,
  entries,
  payments,
  now: 10_000,
  dialogueState: 'idle',
  ...over,
});
const mctx = (over: Partial<MachineContext> = {}): MachineContext => ({
  customers: L.customers,
  menu: L.menu,
  entries,
  payments,
  now: 10_000,
  speaking: false,
  ...over,
});
const idle: DialogueState = { name: 'idle' };

describe('REQ-013', () => {
  describe('parse balance_query', () => {
    it('[REQ-013][REQ-025] Roman Hinglish: "Rohan kitna baaki"', () => {
      expect(parse('Rohan kitna baaki', pctx())).toEqual({
        kind: 'balance_query',
        customer: { status: 'resolved', customerId: 'cust-rohan' },
      });
    });

    it('[REQ-013][REQ-025] Devanagari: "रोहन कितना बाकी"', () => {
      expect(parse('रोहन कितना बाकी', pctx())).toEqual({
        kind: 'balance_query',
        customer: { status: 'resolved', customerId: 'cust-rohan' },
      });
    });

    it('[REQ-013][REQ-025] mixed script: Devanagari name + Roman phrase', () => {
      expect(parse('रोहन kitna baaki', pctx())).toEqual({
        kind: 'balance_query',
        customer: { status: 'resolved', customerId: 'cust-rohan' },
      });
    });

    it('[REQ-013][REQ-025] mixed script: Roman name + Devanagari phrase', () => {
      expect(parse('Rohan कितना बाकी', pctx())).toEqual({
        kind: 'balance_query',
        customer: { status: 'resolved', customerId: 'cust-rohan' },
      });
    });

    it('[REQ-013][REQ-025] English phrase: "balance Priya"', () => {
      expect(parse('balance Priya', pctx())).toEqual({
        kind: 'balance_query',
        customer: { status: 'resolved', customerId: 'cust-priya' },
      });
    });

    it('[REQ-013] balance phrase without a name -> missing customer', () => {
      expect(parse('kitna baaki', pctx())).toEqual({
        kind: 'balance_query',
        customer: { status: 'missing' },
      });
    });
  });

  describe('lastRecords', () => {
    it('[REQ-013] returns the newest 5 across entries and payments, newest first', () => {
      const r = lastRecords('cust-rohan', entries, payments, 5);
      expect(r.map((x) => x.record.id)).toEqual(['e5', 'p2', 'e4', 'e3', 'p1']);
    });

    it('[REQ-013] includes payments and deleted records of both kinds', () => {
      const r = lastRecords('cust-rohan', entries, payments, 5);
      expect(r.some((x) => x.kind === 'payment')).toBe(true);
      expect(r.find((x) => x.record.id === 'e3')?.record.status).toBe('deleted');
      expect(r.find((x) => x.record.id === 'p2')?.record.status).toBe('deleted');
    });

    it('[REQ-013] excludes other customers and returns fewer than 5 when fewer exist', () => {
      const r = lastRecords('cust-aman', entries, payments, 5);
      expect(r.map((x) => x.record.id)).toEqual(['p3', 'o1']);
      expect(lastRecords('cust-priya', entries, payments, 5)).toEqual([]);
    });
  });

  describe('transition: balance answered then idle', () => {
    it('[REQ-013][REQ-025] resolved customer: speaks, shows balance and last 5 records, returns to idle', () => {
      const intent = parse('Rohan kitna baaki', pctx());
      const res = transition(idle, { type: 'INTENT', intent }, mctx());
      // Deleted entry/payment are excluded from the balance: 100 + 50 + 30 + 20 - 40 = 160.
      expect(balance('cust-rohan', entries, payments)).toBe(160);
      expect(res.state).toEqual({ name: 'idle' });
      const params = { customer: 'Rohan', balance: 160 };
      expect(res.effects).toEqual([
        { type: 'speak', replyKey: 'balanceReply', params },
        { type: 'show', replyKey: 'balanceReply', params },
        {
          type: 'showRecords',
          customerId: 'cust-rohan',
          records: lastRecords('cust-rohan', entries, payments, 5),
        },
      ]);
    });

    it('[REQ-013] answers from listening and ends idle without any commit or confirmation', () => {
      const intent = parse('रोहन कितना बाकी', pctx({ dialogueState: 'listening' }));
      const res = transition({ name: 'listening' }, { type: 'INTENT', intent }, mctx());
      expect(res.state).toEqual({ name: 'idle' });
      expect(res.effects.some((e) => e.type === 'commit')).toBe(false);
      expect(res.effects.some((e) => e.type === 'speak' && e.replyKey === 'balanceReply')).toBe(true);
    });

    it('[REQ-013] customer with no records: balance 0 and empty record list', () => {
      const intent = parse('Priya kitna baaki', pctx());
      const res = transition(idle, { type: 'INTENT', intent }, mctx());
      expect(res.state).toEqual({ name: 'idle' });
      expect(res.effects).toContainEqual({ type: 'showRecords', customerId: 'cust-priya', records: [] });
      expect(res.effects).toContainEqual({
        type: 'speak',
        replyKey: 'balanceReply',
        params: { customer: 'Priya', balance: 0 },
      });
    });

    it('[REQ-013] missing customer: asks for the name and stays idle', () => {
      const intent = parse('kitna baaki', pctx());
      const res = transition(idle, { type: 'INTENT', intent }, mctx());
      expect(res.state).toEqual({ name: 'idle' });
      expect(res.effects).toEqual([{ type: 'speak', replyKey: 'askCustomer', params: {} }]);
    });
  });
});
