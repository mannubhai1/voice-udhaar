import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { transliterateToRoman } from '../../src/parser/translit';

const NUM_RUNS = 200;
const devanagariChar = fc.integer({ min: 0x0900, max: 0x097f }).map((c) => String.fromCodePoint(c));
const devanagariText = fc
  .array(fc.oneof(devanagariChar, fc.constant(' '), fc.constantFrom('a', 'Z', '5', ',')), { maxLength: 30 })
  .map((a) => a.join(''));

describe('REQ-011', () => {
  it('Feature: voice-udhaar, Property 28: REQ-011 output has no Devanagari characters', () => {
    fc.assert(
      fc.property(devanagariText, (s) => {
        expect(/[\u0900-\u097F]/.test(transliterateToRoman(s))).toBe(false);
      }),
      { numRuns: NUM_RUNS },
    );
  });
  it('Feature: voice-udhaar, Property 28: REQ-011 Latin text is returned unchanged and re-running is idempotent', () => {
    fc.assert(
      fc.property(fc.string({ unit: 'binary-ascii', maxLength: 40 }), devanagariText, (latin, dev) => {
        expect(transliterateToRoman(latin)).toBe(latin.normalize('NFC'));
        const once = transliterateToRoman(dev);
        expect(transliterateToRoman(once)).toBe(once);
      }),
      { numRuns: NUM_RUNS },
    );
  });
  it('Feature: voice-udhaar, Property 28: REQ-011 never throws on arbitrary unicode', () => {
    fc.assert(
      fc.property(fc.string({ unit: 'binary', maxLength: 60 }), (s) => {
        expect(typeof transliterateToRoman(s)).toBe('string');
      }),
      { numRuns: NUM_RUNS },
    );
  });
});
