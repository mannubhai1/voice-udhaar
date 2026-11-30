import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { addCustomer, addMenuItem, DuplicateNameError } from '../../src/ledger/operations';
import { transition } from '../../src/dialogue/transition';
import type { Ledger } from '../../src/ledger/types';
import type { DialogueState, MachineContext } from '../../src/dialogue/types';

const NOW = 1_700_000_000_000;
const IDLE: DialogueState = { name: 'idle' };

const wordArb = fc.stringMatching(/^[a-z\u0905-\u0939]{1,8}$/);
const nameArb = fc
  .array(wordArb, { minLength: 1, maxLength: 2 })
  .map((w) => w.join(' '));

/** Random upper/lower casing and surrounding whitespace for a name. */
const variantArb = (name: string) =>
  fc
    .tuple(fc.array(fc.boolean(), { minLength: name.length, maxLength: name.length }), fc.constantFrom('', ' ', '  '))
    .map(([flags, pad]) => pad + [...name].map((ch, i) => (flags[i] ? ch.toUpperCase() : ch)).join('') + pad);

const entityArb = fc.record({
  name: nameArb,
  synonyms: fc.array(nameArb, { minLength: 0, maxLength: 2 }),
});

const ledgerArb = fc
  .tuple(fc.array(entityArb, { minLength: 1, maxLength: 5 }), fc.array(entityArb, { minLength: 1, maxLength: 5 }))
  .map(
    ([cs, ms]): Ledger => ({
      version: 1,
      customers: cs.map((c, i) => ({ id: `c${i}`, ...c })),
      menu: ms.map((m, i) => ({ id: `m${i}`, ...m, price: 10 + i })),
      entries: [],
      payments: [],
    }),
  );

const ctxOf = (l: Ledger): MachineContext => ({
  customers: l.customers,
  menu: l.menu,
  entries: l.entries,
  payments: l.payments,
  now: NOW,
  speaking: false,
});

/** Ledger plus one existing customer name-or-synonym and one menu name-or-synonym, with case variants. */
const caseArb = ledgerArb.chain((ledger) => {
  const custNames = ledger.customers.flatMap((c) => [c.name, ...c.synonyms]);
  const menuNames = ledger.menu.flatMap((m) => [m.name, ...m.synonyms]);
  return fc
    .tuple(fc.constantFrom(...custNames), fc.constantFrom(...menuNames))
    .chain(([c, m]) => fc.tuple(variantArb(c), variantArb(m)))
    .map(([custDup, menuDup]) => ({ ledger, custDup, menuDup }));
});

describe('REQ-017', () => {
  it('Feature: voice-udhaar, Property 26: Setup never creates duplicates', () => {
    fc.assert(
      fc.property(caseArb, fc.integer({ min: 1, max: 5000 }), ({ ledger, custDup, menuDup }, price) => {
        const snapshot = JSON.stringify(ledger);

        expect(() => addCustomer(ledger, custDup, NOW)).toThrow(DuplicateNameError);
        expect(() => addMenuItem(ledger, { name: menuDup, price }, NOW)).toThrow(DuplicateNameError);

        const ctx = ctxOf(ledger);
        const c = transition(IDLE, { type: 'INTENT', intent: { kind: 'new_customer', name: custDup } }, ctx);
        const m = transition(IDLE, { type: 'INTENT', intent: { kind: 'add_menu_item', name: menuDup, price } }, ctx);

        for (const r of [c, m]) {
          expect(r.state.name).toBe('idle');
          expect(r.state).not.toHaveProperty('pending');
          expect(r.effects.some((e) => e.type === 'commit')).toBe(false);
          const speaks = r.effects.filter((e) => e.type === 'speak');
          expect(speaks).toHaveLength(1);
          expect(speaks[0]).toMatchObject({ type: 'speak', replyKey: 'alreadyExists' });
        }

        expect(JSON.stringify(ledger)).toBe(snapshot);
      }),
      { numRuns: 200 },
    );
  });
});
