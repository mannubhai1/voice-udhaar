// @Tag("voice-udhaar") @Tag("REQ-008")
// Traceability: REQ-008, REQ-011 -> DES-006, DES-002 -> TSK-1.16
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
const romanOf = (names: string[]): string => names.find((n) => !isDevanagari(n)) as string;
const devaOf = (names: string[]): string => names.find((n) => isDevanagari(n)) as string;

const toDevanagariDigits = (n: number): string =>
  String(n)
    .split('')
    .map((c) => Object.entries(lexicon.devanagariDigits).find(([, v]) => v === Number(c))![0])
    .join('');

// Single-token number words for 1..9 in each script, taken from the lexicon.
const wordsFor = (n: number, deva: boolean): string[] =>
  Object.entries(lexicon.numberWords)
    .filter(([w, v]) => v === n && isDevanagari(w) === deva)
    .map(([w]) => w);

type Script = 'deva' | 'roman';

function quantityText(n: number, script: Script, form: number): string {
  const deva = script === 'deva';
  if (form % 2 === 0) return deva ? toDevanagariDigits(n) : String(n);
  const words = wordsFor(n, deva);
  return words[form % words.length];
}

function render(
  customer: { name: string; synonyms: string[] },
  item: { name: string; synonyms: string[] },
  qty: number,
  scripts: { customer: Script; item: Script; qty: Script },
  form: number,
): string {
  const cNames = [customer.name, ...customer.synonyms];
  const iNames = [item.name, ...item.synonyms];
  const c = scripts.customer === 'deva' ? devaOf(cNames) : romanOf(cNames);
  const i = scripts.item === 'deva' ? devaOf(iNames) : romanOf(iNames);
  const q = quantityText(qty, scripts.qty, form);
  const verb = scripts.qty === 'deva' ? 'लिखो' : 'likho';
  const filler = scripts.customer === 'deva' ? 'के खाते में' : 'ke khate mein';
  return `${c} ${filler} ${q} ${i} ${verb}`;
}

function summary(intent: ReturnType<typeof parse>) {
  if (intent.kind !== 'add_order') return { kind: intent.kind };
  return {
    kind: intent.kind,
    customer: intent.customer,
    lines: intent.lines.map((l) => ({ id: l.menuItemId, quantity: l.quantity })),
  };
}

describe('REQ-008', () => {
  it('Feature: voice-udhaar, Property 9: same order in Devanagari, Roman and mixed script parses identically (REQ-008, REQ-011)', () => {
    const scriptArb = fc.constantFrom<Script>('deva', 'roman');
    fc.assert(
      fc.property(
        fc.constantFrom(...ledger.customers),
        fc.constantFrom(...ledger.menu),
        fc.integer({ min: 1, max: 9 }),
        fc.nat(20),
        scriptArb,
        scriptArb,
        scriptArb,
        (customer, item, qty, form, sc, si, sq) => {
          const expected = {
            kind: 'add_order',
            customer: { status: 'resolved', customerId: customer.id },
            lines: [{ id: item.id, quantity: qty }],
          };
          const deva = summary(
            parse(render(customer, item, qty, { customer: 'deva', item: 'deva', qty: 'deva' }, form), ctx),
          );
          const roman = summary(
            parse(render(customer, item, qty, { customer: 'roman', item: 'roman', qty: 'roman' }, form), ctx),
          );
          const mixed = summary(
            parse(render(customer, item, qty, { customer: sc, item: si, qty: sq }, form), ctx),
          );
          expect(deva).toEqual(expected);
          expect(roman).toEqual(expected);
          expect(mixed).toEqual(expected);
        },
      ),
      { numRuns: 200 },
    );
  });
});
