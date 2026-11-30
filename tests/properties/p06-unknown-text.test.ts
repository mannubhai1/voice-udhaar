// @Tag("voice-udhaar") @Tag("REQ-006")
// Traceability: REQ-006 -> DES-006 -> TSK-1.14
import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { parse } from '../../src/parser/parse';
import { normalize } from '../../src/parser/normalize';
import { levenshtein, threshold } from '../../src/parser/fuzzy';
import { lexicon } from '../../src/lang';
import { preloadLedger } from '../../src/ledger/preload';
import type { ParserContext, ParserDialogueState } from '../../src/parser/types';

const ledger = preloadLedger();

/** Every token known to the language packs, the menu and the customers (normalized). */
const known = new Set<string>();
const addTokens = (s: string) => normalize(s, lexicon).split(' ').filter((t) => t !== '').forEach((t) => known.add(t));
[...Object.keys(lexicon.numberWords), ...Object.keys(lexicon.numberMultipliers), ...Object.keys(lexicon.devanagariDigits)].forEach(addTokens);
[...lexicon.connectors, ...lexicon.currencyUnits, ...lexicon.fillerWords].forEach(addTokens);
Object.values(lexicon.commands).forEach((phrases) => phrases.forEach(addTokens));
[...ledger.menu, ...ledger.customers].forEach((e) => [e.name, ...e.synonyms].forEach(addTokens));
const knownList = [...known];
const knownNames = [...ledger.menu, ...ledger.customers].flatMap((e) =>
  [e.name, ...e.synonyms].map((n) => normalize(n, lexicon)),
);

/** Token of letters rare in the vocabulary, absent from it and farther than the fuzzy threshold from every name. */
const unknownToken = fc
  .stringOf(fc.constantFrom(...'qxzjkvwq'.split('')), { minLength: 5, maxLength: 10 })
  .filter((t) => !known.has(t))
  .filter((t) => knownNames.every((n) => levenshtein(t, n) > threshold(n)));

const states: ParserDialogueState[] = ['idle', 'listening', 'confirming', 'disambiguating'];

describe('REQ-006', () => {
  it('Feature: voice-udhaar, Property 6: text built only from unknown tokens yields unknown (REQ-006)', () => {
    expect(knownList.length).toBeGreaterThan(0);
    fc.assert(
      fc.property(
        fc.array(unknownToken, { minLength: 1, maxLength: 6 }),
        fc.constantFrom(...states),
        (tokens, dialogueState) => {
          const text = tokens.join(' ');
          const ctx: ParserContext = {
            menu: ledger.menu,
            customers: ledger.customers,
            entries: ledger.entries,
            payments: ledger.payments,
            now: 0,
            dialogueState,
          };
          const intent = parse(text, ctx);
          expect(intent.kind).toBe('unknown');
        },
      ),
      { numRuns: 200 },
    );
  });
});
