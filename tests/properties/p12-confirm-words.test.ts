// @Tag("voice-udhaar") @Tag("REQ-010")
// Traceability: REQ-010 -> DES-006 -> TSK-1.18
import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { parse } from '../../src/parser/parse';
import { lexicon } from '../../src/lang';
import { preloadLedger } from '../../src/ledger/preload';
import type { ParserContext } from '../../src/parser/types';

const ledger = preloadLedger();
const ctxFor = (dialogueState: 'confirming' | 'disambiguating'): ParserContext => ({
  menu: ledger.menu,
  customers: ledger.customers,
  entries: ledger.entries,
  payments: ledger.payments,
  now: 1_700_000_000_000,
  dialogueState,
});

const yesWords = lexicon.commands.yes;
const noWords = [...lexicon.commands.no, ...lexicon.commands.cancel];

const state = fc.constantFrom('confirming' as const, 'disambiguating' as const);
const pad = fc.constantFrom('', ' ', '  ', '\t', ' \n ');
const punct = fc.constantFrom('', '.', '!', '?', ',', '...', ' !', '।');
const upper = fc.boolean();

const variant = (words: string[]) =>
  fc
    .record({ word: fc.constantFrom(...words), l: pad, r: pad, p: punct, up: upper, dbl: fc.boolean() })
    .map(({ word, l, r, p, up, dbl }) => {
      let w = up ? word.toUpperCase() : word;
      if (dbl) w = w.replace(/ /g, '   ');
      return l + w + p + r;
    });

describe('REQ-010', () => {
  it('Feature: voice-udhaar, Property 12: every yes word maps to confirm_yes while confirming (REQ-010.1)', () => {
    fc.assert(
      fc.property(state, variant(yesWords), (ds, text) => {
        expect(parse(text, ctxFor(ds)).kind).toBe('confirm_yes');
      }),
      { numRuns: 200 },
    );
  });

  it('Feature: voice-udhaar, Property 12: every no/cancel word maps to confirm_no while confirming (REQ-010.2)', () => {
    fc.assert(
      fc.property(state, variant(noWords), (ds, text) => {
        expect(parse(text, ctxFor(ds)).kind).toBe('confirm_no');
      }),
      { numRuns: 200 },
    );
  });

  it('Feature: voice-udhaar, Property 12: lexicon exhaustively covered (REQ-010.1, REQ-010.2)', () => {
    for (const ds of ['confirming', 'disambiguating'] as const) {
      for (const w of yesWords) expect(parse(w, ctxFor(ds)).kind, w).toBe('confirm_yes');
      for (const w of noWords) expect(parse(w, ctxFor(ds)).kind, w).toBe('confirm_no');
    }
  });
});
