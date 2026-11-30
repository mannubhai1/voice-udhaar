// @Tag("voice-udhaar") @Tag("REQ-003")
// Traceability: REQ-003 -> DES-003 -> TSK-2.8
import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { orderAmount } from '../../src/ledger/balance';
import { commitOrder } from '../../src/ledger/operations';
import { preloadLedger } from '../../src/ledger/preload';
import { parse } from '../../src/parser/parse';
import type { ParserContext } from '../../src/parser/types';
import type { Ledger } from '../../src/ledger/types';

const base = preloadLedger();
const price = fc.integer({ min: 0, max: 100_000 });
const qty = fc.integer({ min: 1, max: 99 });

/** Arbitrary prices for every preloaded menu item. */
const prices = fc.array(price, { minLength: base.menu.length, maxLength: base.menu.length });

function withPrices(ps: number[]): Ledger {
  return { ...base, menu: base.menu.map((m, i) => ({ ...m, price: ps[i] })) };
}

describe('REQ-003', () => {
  it('Feature: voice-udhaar, Property 4: orderAmount equals sum of quantity * unitPrice (REQ-003.4)', () => {
    fc.assert(
      fc.property(
        fc.array(fc.record({ quantity: qty, unitPrice: price }), { maxLength: 10 }),
        (lines) => {
          const expected = lines.reduce((s, l) => s + l.quantity * l.unitPrice, 0);
          expect(orderAmount(lines)).toBe(expected);
        },
      ),
      { numRuns: 100 },
    );
  });

  it('Feature: voice-udhaar, Property 4: commitOrder uses menu prices; changing a price changes the amount (REQ-003.4, REQ-012.6)', () => {
    fc.assert(
      fc.property(
        prices,
        fc.array(fc.tuple(fc.nat({ max: base.menu.length - 1 }), qty), { minLength: 1, maxLength: 6 }),
        fc.integer({ min: 1, max: 1000 }),
        (ps, picks, delta) => {
          const ledger = withPrices(ps);
          const draft = {
            customerId: ledger.customers[0].id,
            lines: picks.map(([i, quantity]) => ({ menuItemId: ledger.menu[i].id, quantity })),
          };
          const out = commitOrder(ledger, draft, 1_700_000_000_000);
          const entry = out.entries[out.entries.length - 1];
          const expected = picks.reduce((s, [i, q]) => s + q * ps[i], 0);
          expect(entry.amount).toBe(expected);
          entry.items.forEach((l, k) => expect(l.unitPrice).toBe(ps[picks[k][0]]));

          // Bump the price of the first picked item; amount shifts by delta * total qty of that item.
          const target = picks[0][0];
          const ps2 = ps.slice();
          ps2[target] = ps[target] + delta;
          const out2 = commitOrder(withPrices(ps2), draft, 1_700_000_000_000);
          const totalQty = picks.filter(([i]) => i === target).reduce((s, [, q]) => s + q, 0);
          expect(out2.entries[out2.entries.length - 1].amount).toBe(expected + delta * totalQty);
        },
      ),
      { numRuns: 100 },
    );
  });

  it('Feature: voice-udhaar, Property 4: parsed unit prices come from the supplied menu (REQ-002.4, REQ-012.6)', () => {
    fc.assert(
      fc.property(
        prices,
        fc.shuffledSubarray(
          base.menu.map((m) => m.name),
          { minLength: 1, maxLength: base.menu.length },
        ),
        fc.constantFrom('2', '3', '5', '10'),
        (ps, names, q) => {
          const ledger = withPrices(ps);
          const ctx: ParserContext = {
            menu: ledger.menu,
            customers: ledger.customers,
            entries: [],
            payments: [],
            now: 1_700_000_000_000,
            dialogueState: 'idle',
          };
          const text = `Rohan ke naam pe ${names.map((n) => `${q} ${n}`).join(' aur ')} add karo`;
          const intent = parse(text, ctx);
          expect(intent.kind).toBe('add_order');
          if (intent.kind !== 'add_order') return;
          expect(intent.lines.length).toBe(names.length);
          for (const line of intent.lines) {
            const item = ledger.menu.find((m) => m.id === line.menuItemId)!;
            expect(line.unitPrice).toBe(item.price);
          }
          const expected = intent.lines.reduce((s, l) => s + l.quantity * l.unitPrice, 0);
          expect(orderAmount(intent.lines)).toBe(expected);
        },
      ),
      { numRuns: 100 },
    );
  });
});
