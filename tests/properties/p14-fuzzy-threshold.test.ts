import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { resolve, threshold, levenshtein } from '../../src/parser/fuzzy';
import type { FuzzyCandidate } from '../../src/parser/fuzzy';

// Small alphabet so near-collisions and ambiguity occur often. Lowercase, no spaces:
// the resolver's normalisation is the identity on these strings.
const word = fc.stringOf(fc.constantFrom('a', 'b', 'c', 'd'), { minLength: 1, maxLength: 9 });
const names = fc.uniqueArray(word, { minLength: 1, maxLength: 6 });

const expectedLimit = (name: string): number => (Array.from(name).length <= 5 ? 1 : 2);

describe('REQ-011', () => {
  it('Feature: voice-udhaar, Property 14: [REQ-011] threshold is 1 for <=5 chars, else 2', () => {
    fc.assert(
      fc.property(word, (name) => {
        expect(threshold(name)).toBe(expectedLimit(name));
      }),
      { numRuns: 100 },
    );
  });

  it('Feature: voice-udhaar, Property 14: [REQ-011] [REQ-018] fuzzy acceptance follows the length threshold', () => {
    // **Validates: Requirements 11.5, 11.6, 18.2**
    fc.assert(
      fc.property(names, word, (nameList, spoken) => {
        fc.pre(!nameList.includes(spoken)); // no exact match
        const candidates: FuzzyCandidate<string>[] = nameList.map((n) => ({ item: n, names: [n] }));
        const accepted = nameList.filter((n) => levenshtein(spoken, n) <= expectedLimit(n));
        const result = resolve(spoken, candidates);

        if (accepted.length === 0) {
          expect(result.kind).toBe('none');
        } else if (accepted.length === 1) {
          expect(result.kind).toBe('fuzzy');
          expect(result.match).toBe(accepted[0]);
        } else {
          expect(result.kind).toBe('ambiguous');
          expect([...(result.candidates ?? [])].sort()).toEqual([...accepted].sort());
        }
      }),
      { numRuns: 200 },
    );
  });

  it('Feature: voice-udhaar, Property 14: [REQ-011] [REQ-018] a name is never accepted beyond its threshold', () => {
    // **Validates: Requirements 11.5, 11.6, 18.2**
    fc.assert(
      fc.property(word, word, (name, spoken) => {
        fc.pre(name !== spoken);
        const result = resolve(spoken, [{ item: name, names: [name] }]);
        const d = levenshtein(spoken, name);
        if (d <= expectedLimit(name)) {
          expect(result).toEqual({ kind: 'fuzzy', match: name });
        } else {
          expect(result.kind).toBe('none');
        }
      }),
      { numRuns: 200 },
    );
  });

  it('[REQ-011] [REQ-018] "rohin" is ambiguous between rohan and rohit', () => {
    const r = resolve('rohin', [
      { item: 'rohan', names: ['rohan'] },
      { item: 'rohit', names: ['rohit'] },
    ]);
    expect(r.kind).toBe('ambiguous');
    expect(r.candidates).toEqual(['rohan', 'rohit']);
  });
});
