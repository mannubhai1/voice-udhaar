// @Tag("voice-udhaar") @Tag("REQ-008")
// Traceability: REQ-008 -> DES-006 -> TSK-1.17
import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { parse } from '../../src/parser/parse';
import { preloadLedger } from '../../src/ledger/preload';
import { lexicon } from '../../src/lang';
import type { ParserContext } from '../../src/parser/types';

const ledger = preloadLedger();
const ctx: ParserContext = {
  menu: ledger.menu,
  customers: ledger.customers,
  entries: ledger.entries,
  payments: ledger.payments,
  now: 0,
  dialogueState: 'idle',
};

const isDevanagari = (s: string): boolean => /[\u0900-\u097F]/.test(s);
const nameOf = (names: string[], deva: boolean): string =>
  names.find((n) => isDevanagari(n) === deva) ?? names[0];

// Connectors come from the lexicon: aur, और, and, ','. Only a pure connector word is joined by spaces.
const connectors = lexicon.connectors;

// The preload menu has four items, so a list of distinct items is bounded by the menu size (max 5 per design).
const itemsArb = fc.uniqueArray(fc.constantFrom(...ledger.menu), {
  minLength: 1,
  maxLength: Math.min(5, ledger.menu.length),
  selector: (m) => m.id,
});

describe('REQ-008', () => {
  it('Feature: voice-udhaar, Property 10: multiple distinct items joined by connectors are all extracted with quantities (REQ-008.3)', () => {
    fc.assert(
      fc.property(
        itemsArb,
        fc.array(fc.integer({ min: 1, max: 9 }), { minLength: 5, maxLength: 5 }),
        fc.array(fc.constantFrom(...connectors), { minLength: 5, maxLength: 5 }),
        fc.array(fc.boolean(), { minLength: 5, maxLength: 5 }),
        (items, qtys, conns, scripts) => {
          const parts = items.map((item, i) => {
            const name = nameOf([item.name, ...item.synonyms], scripts[i]);
            return `${qtys[i]} ${name}`;
          });
          let text = parts[0];
          for (let i = 1; i < parts.length; i++) text += ` ${conns[i]} ${parts[i]}`;

          const intent = parse(text, ctx);
          expect(intent.kind).toBe('add_order');
          if (intent.kind !== 'add_order') return;
          const got = intent.lines.map((l) => [l.menuItemId, l.quantity]);
          const want = items.map((m, i) => [m.id, qtys[i]]);
          expect(got).toEqual(want);
        },
      ),
      { numRuns: 200 },
    );
  });
});
