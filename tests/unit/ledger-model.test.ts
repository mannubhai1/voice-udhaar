import { describe, expect, it } from 'vitest';
import { balance, orderAmount } from '../../src/ledger/balance';
import { preloadLedger } from '../../src/ledger/preload';
import type { Entry, Payment } from '../../src/ledger/types';

describe('REQ-002', () => {
  it('[REQ-002] preload has the demo menu and customers', () => {
    const l = preloadLedger();
    expect(l.menu.map((m) => [m.name, m.price])).toEqual([
      ['shikanji', 30],
      ['sandwich', 50],
      ['cold coffee', 60],
      ['water', 20],
    ]);
    expect(l.customers.map((c) => c.name)).toEqual(['Rohan', 'Rohit', 'Aman', 'Priya', 'Sharma ji']);
    expect(l.customers[0].synonyms).toContain('रोहन');
  });

  it('[REQ-002] preloadLedger returns independent copies', () => {
    const a = preloadLedger();
    a.menu[0].price = 999;
    expect(preloadLedger().menu[0].price).toBe(30);
  });
});

describe('REQ-003', () => {
  const entry = (amount: number, status: 'active' | 'deleted'): Entry => ({
    id: String(Math.random()),
    customerId: 'c1',
    items: [],
    amount,
    timestamp: 0,
    status,
  });
  const pay = (amount: number, status: 'active' | 'deleted'): Payment => ({
    id: String(Math.random()),
    customerId: 'c1',
    amount,
    timestamp: 0,
    status,
  });

  it('[REQ-003] order amount of 3 shikanji and 1 sandwich is 140', () => {
    expect(
      orderAmount([
        { quantity: 3, unitPrice: 30 },
        { quantity: 1, unitPrice: 50 },
      ]),
    ).toBe(140);
  });

  it('[REQ-003] balance ignores deleted records and other customers', () => {
    const other: Entry = { ...entry(500, 'active'), customerId: 'c2' };
    expect(
      balance('c1', [entry(140, 'active'), entry(60, 'deleted'), other], [pay(40, 'active'), pay(10, 'deleted')]),
    ).toBe(100);
  });
});
