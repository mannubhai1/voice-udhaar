import { describe, expect, it } from 'vitest';
import { commitOrder } from '../../src/ledger/operations';
import { preloadLedger } from '../../src/ledger/preload';

describe('REQ-012', () => {
  it('[REQ-012] commitOrder appends an active entry priced from the menu', () => {
    const l = preloadLedger();
    const out = commitOrder(
      l,
      {
        customerId: 'cust-rohan',
        lines: [
          { menuItemId: 'item-shikanji', quantity: 2 },
          { menuItemId: 'item-sandwich', quantity: 1 },
        ],
      },
      1000,
    );
    expect(out.entries).toHaveLength(1);
    const e = out.entries[0];
    expect(e.status).toBe('active');
    expect(e.customerId).toBe('cust-rohan');
    expect(e.timestamp).toBe(1000);
    expect(e.amount).toBe(2 * 30 + 50);
    expect(e.items).toEqual([
      { menuItemId: 'item-shikanji', name: 'shikanji', quantity: 2, unitPrice: 30 },
      { menuItemId: 'item-sandwich', name: 'sandwich', quantity: 1, unitPrice: 50 },
    ]);
  });

  it('[REQ-012] commitOrder does not mutate its input', () => {
    const l = preloadLedger();
    const snapshot = JSON.stringify(l);
    const out = commitOrder(l, { customerId: 'cust-aman', lines: [{ menuItemId: 'item-water', quantity: 1 }] }, 5);
    expect(JSON.stringify(l)).toBe(snapshot);
    expect(out).not.toBe(l);
    expect(out.entries).not.toBe(l.entries);
  });

  it('[REQ-012] commitOrder generates unique ids for same-timestamp orders', () => {
    const d = { customerId: 'cust-aman', lines: [{ menuItemId: 'item-water', quantity: 1 }] };
    const out = commitOrder(commitOrder(preloadLedger(), d, 7), d, 7);
    expect(new Set(out.entries.map((e) => e.id)).size).toBe(2);
  });

  it('[REQ-012] commitOrder throws on unknown customer or menu item', () => {
    const l = preloadLedger();
    expect(() => commitOrder(l, { customerId: 'nope', lines: [] }, 1)).toThrow(/Unknown customer/);
    expect(() =>
      commitOrder(l, { customerId: 'cust-aman', lines: [{ menuItemId: 'nope', quantity: 1 }] }, 1),
    ).toThrow(/Unknown menu item/);
  });
});
