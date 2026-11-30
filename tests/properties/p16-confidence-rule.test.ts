import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { meetsThreshold } from '../../src/dialogue/transition';

describe('REQ-020', () => {
  it('Feature: voice-udhaar, Property 16: [REQ-020] undefined, 0 and NaN are treated as usable', () => {
    // **Validates: Requirements 20.2, 20.5**
    fc.assert(
      fc.property(fc.constantFrom<number | undefined>(undefined, 0, NaN, -0), (c) => {
        expect(meetsThreshold(c)).toBe(true);
      }),
      { numRuns: 100 },
    );
  });

  it('Feature: voice-udhaar, Property 16: [REQ-020] c >= 0.6 meets the threshold', () => {
    // **Validates: Requirements 20.2, 20.5**
    fc.assert(
      fc.property(fc.double({ min: 0.6, max: 1e6, noNaN: true }), (c) => {
        expect(meetsThreshold(c)).toBe(true);
      }),
      { numRuns: 100 },
    );
  });

  it('Feature: voice-udhaar, Property 16: [REQ-020] 0 < c < 0.6 fails the threshold', () => {
    // **Validates: Requirements 20.2, 20.5**
    fc.assert(
      fc.property(
        fc.double({ min: Number.MIN_VALUE, max: 0.6, noNaN: true }).filter((c) => c > 0 && c < 0.6),
        (c) => {
          expect(meetsThreshold(c)).toBe(false);
        },
      ),
      { numRuns: 100 },
    );
  });
});
