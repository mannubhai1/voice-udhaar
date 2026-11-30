import { describe, expect, it } from 'vitest';
import { transition } from '../../src/dialogue/transition';
import type { DialogueState, Effect, MachineContext } from '../../src/dialogue/types';
import { balance } from '../../src/ledger/balance';
import { commitPayment } from '../../src/ledger/operations';
import { preloadLedger } from '../../src/ledger/preload';
import type { Entry, Payment } from '../../src/ledger/types';
import { parse } from '../../src/parser/parse';
import type { ParserContext } from '../../src/parser/types';

const L = preloadLedger();

const entries: Entry[] = [
  {
    id: 'e1',
    customerId: 'cust-rohan',
    items: [{ menuItemId: 'item-water', name: 'water', quantity: 1, unitPrice: 500 }],
    amount: 500,
    timestamp: 1000,
    status: 'active',
  },
];
const payments: Payment[] = [];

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

const rohanPayment = (amount: number) => ({
  kind: 'payment',
  customer: { status: 'resolved', customerId: 'cust-rohan' },
  amount,
});

describe('REQ-014', () => {
  describe('parse payment', () => {
    it('[REQ-014][REQ-025] "Rohan ne do sau rupaye diye" gives payment 200', () => {
      expect(parse('Rohan ne do sau rupaye diye', pctx())).toEqual(rohanPayment(200));
    });

    it('[REQ-014][REQ-025] "Rohan ne 200 rupaye diye" gives payment 200', () => {
      expect(parse('Rohan ne 200 rupaye diye', pctx())).toEqual(rohanPayment(200));
    });

    it('[REQ-014][REQ-025] "₹200 Rohan diye" gives payment 200', () => {
      expect(parse('₹200 Rohan diye', pctx())).toEqual(rohanPayment(200));
    });

    it('[REQ-014][REQ-025] "Rohan ne ₹200 diye" gives payment 200', () => {
      expect(parse('Rohan ne ₹200 diye', pctx())).toEqual(rohanPayment(200));
    });

    it('[REQ-014][REQ-025] Devanagari digits "Rohan ne २०० rupees diye" gives payment 200', () => {
      expect(parse('Rohan ne २०० rupees diye', pctx())).toEqual(rohanPayment(200));
    });

    it('[REQ-014][REQ-025] "२०० rupees" with Devanagari name gives payment 200', () => {
      expect(parse('रोहन ने २०० rupees दिए', pctx())).toEqual(rohanPayment(200));
    });
  });

  describe('confirming payment', () => {
    const intent = () => parse('Rohan ne 200 rupaye diye', pctx());
    const confirming = () => transition(idle, { type: 'INTENT', intent: intent() }, mctx());

    it('[REQ-014][REQ-007] read-back shows the balance after payment and enters confirming', () => {
      const res = confirming();
      expect(res.state).toEqual({
        name: 'confirming',
        pending: { kind: 'payment', payment: { customerId: 'cust-rohan', amount: 200 } },
      });
      expect(res.effects).toEqual([
        { type: 'speak', replyKey: 'paymentReadback', params: { customer: 'Rohan', amount: 200, balance: 300 } },
      ]);
    });

    it('[REQ-014][REQ-007] no commit effect before YES', () => {
      const res = confirming();
      expect(res.effects.some((e: Effect) => e.type === 'commit')).toBe(false);
      expect(res.state.name).toBe('confirming');
    });

    it('[REQ-014][REQ-007] NO cancels without any commit', () => {
      const res = transition(confirming().state, { type: 'NO' }, mctx());
      expect(res.state).toEqual({ name: 'idle' });
      expect(res.effects.some((e: Effect) => e.type === 'commit')).toBe(false);
    });

    it('[REQ-014][REQ-007] YES emits exactly one commit of the pending payment', () => {
      const res = transition(confirming().state, { type: 'YES' }, mctx());
      expect(res.state).toEqual({ name: 'idle' });
      expect(res.effects.filter((e: Effect) => e.type === 'commit')).toEqual([
        { type: 'commit', action: { kind: 'payment', payment: { customerId: 'cust-rohan', amount: 200 } } },
      ]);
    });

    it('[REQ-014] confirm lowers the balance by the paid amount', () => {
      const res = transition(confirming().state, { type: 'YES' }, mctx());
      const commit = res.effects.find((e: Effect) => e.type === 'commit');
      if (!commit || commit.type !== 'commit' || commit.action.kind !== 'payment') {
        throw new Error('expected payment commit');
      }
      const before = balance('cust-rohan', entries, payments);
      const next = commitPayment(L, { ...commit.action.payment }, 20_000);
      const after = balance('cust-rohan', [...L.entries, ...entries], [...next.payments]);
      expect(before).toBe(500);
      expect(after).toBe(300);
    });
  });
});

describe('REQ-007', () => {
  it('[REQ-007][REQ-014] commitPayment does not mutate the input ledger', () => {
    const before = L.payments.length;
    const next = commitPayment(L, { customerId: 'cust-rohan', amount: 200 }, 1);
    expect(L.payments.length).toBe(before);
    expect(next.payments.length).toBe(before + 1);
  });
});
