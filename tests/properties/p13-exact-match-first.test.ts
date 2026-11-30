import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { resolve, type FuzzyCandidate } from '../../src/parser/fuzzy';

const norm = (s: string) => s.normalize('NFC').toLowerCase().replace(/\s+/g, ' ').trim();

const word = fc.stringMatching(/^[a-z]{3,8}$/);

/** Entities with pairwise-disjoint normalized names, each with a name and 0-2 synonyms. */
const entities = fc
  .array(fc.record({ name: word, synonyms: fc.array(word, { maxLength: 2 }) }), { minLength: 1, maxLength: 6 })
  .map((list) => {
    const seen = new Set<string>();
    const out: FuzzyCandidate<number>[] = [];
    list.forEach((e, i) => {
      const names = [e.name, ...e.synonyms].filter((n) => {
        const k = norm(n);
        if (seen.has(k)) return false;
        seen.add(k);
        return true;
      });
      if (names.length > 0) out.push({ item: i, names });
    });
    return out;
  })
  .filter((l) => l.length > 0);

describe('REQ-011', () => {
  it('[REQ-011] Feature: voice-udhaar, Property 13: exact match on name or synonym returns exact', () => {
    fc.assert(
      fc.property(entities, fc.nat(), fc.nat(), fc.boolean(), (cands, ci, ni, upper) => {
        const c = cands[ci % cands.length];
        const name = c.names[ni % c.names.length];
        const spoken = upper ? ` ${name.toUpperCase()} ` : name;
        const r = resolve(spoken, cands);
        expect(r.kind).toBe('exact');
        expect(r.match).toBe(c.item);
      }),
      { numRuns: 200 },
    );
  });

  it('[REQ-011] Feature: voice-udhaar, Property 13: near-neighbour entities do not change exact result', () => {
    fc.assert(
      fc.property(word, fc.constantFrom('a', 'e', 'i', 'o', 'u', 'x'), (base, ch) => {
        const neighbour = base.slice(0, -1) + (base.endsWith(ch) ? 'z' : ch);
        fc.pre(norm(neighbour) !== norm(base));
        const cands: FuzzyCandidate<string>[] = [
          { item: 'base', names: [base] },
          { item: 'neighbour', names: [neighbour] },
        ];
        for (const order of [cands, [...cands].reverse()]) {
          const r = resolve(base, order);
          expect(r.kind).toBe('exact');
          expect(r.match).toBe('base');
        }
      }),
      { numRuns: 200 },
    );
  });

  it('[REQ-011] Feature: voice-udhaar, Property 13: Rohan with Rohan and Rohit selects Rohan', () => {
    const cands: FuzzyCandidate<string>[] = [
      { item: 'Rohit', names: ['Rohit'] },
      { item: 'Rohan', names: ['Rohan'] },
    ];
    expect(resolve('Rohan', cands)).toEqual({ kind: 'exact', match: 'Rohan' });
    expect(resolve('Rohit', cands)).toEqual({ kind: 'exact', match: 'Rohit' });
  });
});
