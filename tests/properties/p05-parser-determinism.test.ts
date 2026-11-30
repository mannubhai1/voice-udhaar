// @Tag("voice-udhaar") @Tag("REQ-006")
// Traceability: REQ-006 -> DES-006 -> TSK-1.13
import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { parse } from '../../src/parser/parse';
import { preloadLedger } from '../../src/ledger/preload';
import type { ParserContext } from '../../src/parser/types';

const fragments = [
  'rohan', 'rohit', 'aman', 'priya', 'sharma ji', 'रोहन', 'अमन', 'shikanji', 'sandwich',
  'cold coffee', 'water', 'पानी', 'दो', 'teen', '2', '3', '50', 'ek', 'का', 'ke', 'liye',
  'haan', 'yes', 'nahi', 'cancel', 'हाँ', 'नहीं', 'xyz', 'sharma', 'ro', 'udhaar', 'likh',
];
const transcript = fc.oneof(
  fc.array(fc.constantFrom(...fragments), { maxLength: 8 }).map((w) => w.join(' ')),
  fc.string({ maxLength: 40 }),
  fc.stringMatching(/^[a-z ]{0,30}$/),
);
const dialogueState = fc.constantFrom(
  'idle' as const,
  'listening' as const,
  'confirming' as const,
  'disambiguating' as const,
);
const context: fc.Arbitrary<ParserContext> = fc
  .record({ now: fc.integer({ min: 0, max: 2_000_000_000_000 }), dialogueState })
  .map(({ now, dialogueState: ds }) => {
    const l = preloadLedger();
    return { menu: l.menu, customers: l.customers, entries: l.entries, payments: l.payments, now, dialogueState: ds };
  });

describe('REQ-006', () => {
  it('Feature: voice-udhaar, Property 5: parse is deterministic and does not mutate inputs (REQ-006.1, REQ-006.3)', () => {
    fc.assert(
      fc.property(transcript, context, (text, ctx) => {
        const ctxCopy = structuredClone(ctx);
        const ctxEqual = structuredClone(ctx);
        const first = parse(text, ctx);
        const second = parse(text, ctxEqual);
        expect(second).toEqual(first);
        expect(ctx).toEqual(ctxCopy);
        expect(ctxEqual).toEqual(ctxCopy);
        expect(text).toBe(String(text));
        // same context object reused also yields equal result
        expect(parse(text, ctx)).toEqual(first);
      }),
      { numRuns: 200 },
    );
  });
});
