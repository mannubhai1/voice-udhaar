// @Tag("voice-udhaar") @Tag("REQ-007")
// Traceability: REQ-007 -> DES-004 -> TSK-1.8
import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { parseNumber } from '../../src/parser/numbers';
import { lexicon } from '../../src/lang';

const toDevanagari = (n: number): string =>
  String(n)
    .split('')
    .map((c) => {
      const entry = Object.entries(lexicon.devanagariDigits).find(([, v]) => v === Number(c));
      if (!entry) throw new Error(`no Devanagari digit for ${c}`);
      return entry[0];
    })
    .join('');

describe('REQ-007', () => {
  it('Feature: voice-udhaar, Property 7: ASCII and Devanagari digit strings parse to n (REQ-007)', () => {
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 9999 }), (n) => {
        const ascii = parseNumber([String(n)], 0);
        const deva = parseNumber([toDevanagari(n)], 0);
        expect(ascii).toEqual({ value: n, consumed: 1 });
        expect(deva).toEqual({ value: n, consumed: 1 });
      }),
      { numRuns: 100 },
    );
  });

  it('Feature: voice-udhaar, Property 7: every number word parses to its mapped value (REQ-007)', () => {
    const entries = Object.entries(lexicon.numberWords);
    expect(entries.length).toBeGreaterThan(0);
    fc.assert(
      fc.property(fc.constantFrom(...entries), ([word, value]) => {
        const r = parseNumber([word], 0);
        expect(r).toEqual({ value, consumed: 1 });
      }),
      { numRuns: 100 },
    );
  });

  it('Feature: voice-udhaar, Property 7: compound hundreds (<1..9> sau) give k*100 (REQ-007)', () => {
    const bases = Object.entries(lexicon.numberWords).filter(([, v]) => v >= 1 && v <= 9);
    const mults = Object.entries(lexicon.numberMultipliers).filter(([, v]) => v === 100);
    expect(bases.length).toBeGreaterThan(0);
    expect(mults.length).toBeGreaterThan(0);
    fc.assert(
      fc.property(
        fc.constantFrom(...bases),
        fc.constantFrom(...mults),
        ([word, k], [mult]) => {
          const r = parseNumber([word, mult], 0);
          expect(r).toEqual({ value: k * 100, consumed: 2 });
        },
      ),
      { numRuns: 100 },
    );
  });

  it('Feature: voice-udhaar, Property 7: digit-form compound hundreds in both scripts (REQ-007)', () => {
    const mults = Object.keys(lexicon.numberMultipliers);
    fc.assert(
      fc.property(fc.integer({ min: 1, max: 9 }), fc.constantFrom(...mults), fc.boolean(), (k, mult, deva) => {
        const tok = deva ? toDevanagari(k) : String(k);
        const r = parseNumber([tok, mult], 0);
        expect(r).toEqual({ value: k * lexicon.numberMultipliers[mult], consumed: 2 });
      }),
      { numRuns: 100 },
    );
  });
});
