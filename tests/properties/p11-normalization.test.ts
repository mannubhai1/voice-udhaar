import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { normalize } from '../../src/parser/normalize';

const NUM_RUNS = 200;

// Punctuation that normalize() turns into whitespace ("," and "₹" are kept by design).
const strippedPunct = fc.constantFrom('.', '!', '?', ';', ':', '-', '"', "'", '(', ')', '/', '*');
const spaces = fc.array(fc.constantFrom(' ', '\t', '\n'), { maxLength: 4 }).map((a) => a.join(''));

// Mixed English / Hinglish / Devanagari / digits / currency text.
const word = fc.constantFrom(
  'ramesh', 'ko', 'diye', 'rupaye', 'Paid', 'UDHAAR', 'kitna', 'baaki', '200', '₹', ',', 'रमेश', 'को', '५००',
);
const text = fc
  .array(fc.tuple(word, fc.constantFrom(' ', '  ', ', ', '. ', '!')), { maxLength: 8 })
  .map((a) => a.map(([w, s]) => w + s).join(''));

const asciiText = fc.string({ unit: 'binary-ascii', maxLength: 40 });

function flipCase(s: string, mask: boolean[]): string {
  let i = 0;
  return s.replace(/[a-zA-Z]/g, (c) => (mask[i++ % Math.max(mask.length, 1)] ? c.toUpperCase() : c.toLowerCase()));
}

describe('REQ-008', () => {
  it('Feature: voice-udhaar, Property 11: REQ-008 normalize is idempotent (arbitrary unicode)', () => {
    fc.assert(
      fc.property(fc.string({ unit: 'binary', maxLength: 60 }), (s) => {
        const once = normalize(s);
        expect(normalize(once)).toBe(once);
      }),
      { numRuns: NUM_RUNS },
    );
  });

  it('Feature: voice-udhaar, Property 11: REQ-008 normalize is idempotent (domain text)', () => {
    fc.assert(
      fc.property(text, asciiText, (a, b) => {
        for (const s of [a, b]) {
          const once = normalize(s);
          expect(normalize(once)).toBe(once);
        }
      }),
      { numRuns: NUM_RUNS },
    );
  });

  it('Feature: voice-udhaar, Property 11: REQ-008 invariant to Latin letter case', () => {
    fc.assert(
      fc.property(text, fc.array(fc.boolean(), { minLength: 1, maxLength: 16 }), (s, mask) => {
        expect(normalize(flipCase(s, mask))).toBe(normalize(s));
      }),
      { numRuns: NUM_RUNS },
    );
  });

  it('Feature: voice-udhaar, Property 11: REQ-008 invariant to surrounding whitespace', () => {
    fc.assert(
      fc.property(text, spaces, spaces, (s, pre, post) => {
        expect(normalize(pre + s + post)).toBe(normalize(s));
      }),
      { numRuns: NUM_RUNS },
    );
  });

  it('Feature: voice-udhaar, Property 11: REQ-008 invariant to trailing punctuation', () => {
    fc.assert(
      fc.property(text, fc.array(strippedPunct, { minLength: 1, maxLength: 4 }), spaces, (s, punct, sp) => {
        expect(normalize(s + punct.join('') + sp)).toBe(normalize(s));
      }),
      { numRuns: NUM_RUNS },
    );
  });
});
