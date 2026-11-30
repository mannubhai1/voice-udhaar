// @Tag("voice-udhaar") @Tag("REQ-011")
// Traceability: REQ-011 -> DES-005 -> TSK-1.12
import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { levenshtein } from '../../src/parser/fuzzy';

const str = fc.string({ maxLength: 20 });
const uni = fc.string({ unit: 'binary', maxLength: 20 });
const opts = { numRuns: 100 };

describe('REQ-011', () => {
  it('Feature: voice-udhaar, Property 15: identity d(a,a)=0 and d(a,b)=0 only if a=b (REQ-011)', () => {
    fc.assert(
      fc.property(str, str, (a, b) => {
        expect(levenshtein(a, a)).toBe(0);
        if (levenshtein(a, b) === 0) expect(a).toBe(b);
      }),
      opts,
    );
  });

  it('Feature: voice-udhaar, Property 15: symmetry d(a,b)=d(b,a) (REQ-011)', () => {
    fc.assert(
      fc.property(uni, uni, (a, b) => {
        expect(levenshtein(a, b)).toBe(levenshtein(b, a));
      }),
      opts,
    );
  });

  it('Feature: voice-udhaar, Property 15: triangle inequality (REQ-011)', () => {
    fc.assert(
      fc.property(str, str, str, (a, b, c) => {
        expect(levenshtein(a, c)).toBeLessThanOrEqual(levenshtein(a, b) + levenshtein(b, c));
      }),
      opts,
    );
  });

  it('Feature: voice-udhaar, Property 15: non-negativity and upper bound max(len) (REQ-011)', () => {
    fc.assert(
      fc.property(str, str, (a, b) => {
        const d = levenshtein(a, b);
        expect(d).toBeGreaterThanOrEqual(0);
        expect(Number.isInteger(d)).toBe(true);
        expect(d).toBeLessThanOrEqual(Math.max(a.length, b.length));
      }),
      opts,
    );
  });
});
