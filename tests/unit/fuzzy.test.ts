import { describe, it, expect } from 'vitest';
import { levenshtein, threshold, resolve } from '../../src/parser/fuzzy';

const cands = (...names: string[][]) => names.map((n) => ({ item: n[0], names: n }));

describe('REQ-011', () => {
  it('[REQ-011] levenshtein known pairs', () => {
    expect(levenshtein('kitten', 'sitting')).toBe(3);
    expect(levenshtein('rohan', 'rohit')).toBe(2);
    expect(levenshtein('rohin', 'rohan')).toBe(1);
    expect(levenshtein('', 'abc')).toBe(3);
    expect(levenshtein('abc', '')).toBe(3);
    expect(levenshtein('same', 'same')).toBe(0);
    expect(levenshtein('flaw', 'lawn')).toBe(2);
  });

  it('[REQ-011] levenshtein counts Devanagari code points', () => {
    expect(levenshtein('रोहन', 'रोहित')).toBe(2);
  });

  it('[REQ-011] threshold is 1 for 5 characters, 2 for 6', () => {
    expect(threshold('aman')).toBe(1);
    expect(threshold('rohan')).toBe(1);
    expect(threshold('rohit1')).toBe(2);
    expect(threshold('priyaa')).toBe(2);
  });

  it('[REQ-011] 5-character name accepts distance 1, rejects distance 2', () => {
    expect(resolve('rohin', cands(['rohan'], ['priya'])).kind).toBe('fuzzy');
    expect(resolve('rhn', cands(['rohan'])).kind).toBe('none'); // distance 2
    expect(resolve('rhan', cands(['rohan'])).kind).toBe('fuzzy'); // distance 1
  });

  it('[REQ-011] 6-character name accepts distance 2, rejects distance 3', () => {
    expect(resolve('shikanj', cands(['sandwich'], ['shikanji'])).kind).toBe('fuzzy'); // 8 chars, d=1
    expect(resolve('sandwch', cands(['sandwich'])).kind).toBe('fuzzy');
    expect(resolve('abcdgh', cands(['abcdef'])).kind).toBe('fuzzy'); // d=2
    expect(resolve('abcxyz', cands(['abcdef'])).kind).toBe('none'); // d=3
  });

  it('[REQ-011] exact match first: Rohan with Rohan and Rohit selects Rohan', () => {
    const r = resolve('rohan', cands(['rohan'], ['rohit']));
    expect(r).toEqual({ kind: 'exact', match: 'rohan' });
  });

  it('[REQ-011] exact match on synonym, case-insensitive', () => {
    const r = resolve('ROHAN', [{ item: 'c1', names: ['Rohan', 'रोहन'] }, { item: 'c2', names: ['Rohit'] }]);
    expect(r).toEqual({ kind: 'exact', match: 'c1' });
    expect(resolve('रोहन', [{ item: 'c1', names: ['Rohan', 'रोहन'] }]).kind).toBe('exact');
  });

  it('[REQ-018] two exact owners are ambiguous', () => {
    const r = resolve('amit', [{ item: 'a', names: ['amit'] }, { item: 'b', names: ['amit'] }]);
    expect(r.kind).toBe('ambiguous');
    expect(r.candidates).toEqual(['a', 'b']);
  });

  it('[REQ-018] near both Rohan and Rohit is ambiguous', () => {
    const r = resolve('rohin', cands(['rohan'], ['rohit']));
    expect(r.kind).toBe('ambiguous');
    expect(r.candidates).toEqual(['rohan', 'rohit']);
  });

  it('[REQ-011] empty or unrelated input gives none', () => {
    expect(resolve('', cands(['rohan'])).kind).toBe('none');
    expect(resolve('   ', cands(['rohan'])).kind).toBe('none');
    expect(resolve('zzzzzz', cands(['rohan'])).kind).toBe('none');
    expect(resolve('rohan', []).kind).toBe('none');
  });
});
