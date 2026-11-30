import { describe, it, expect } from 'vitest';
import { parseNumber } from '../../src/parser/numbers';
import { normalize } from '../../src/parser/normalize';

const num = (s: string) => parseNumber(normalize(s).split(' '), 0);

describe('REQ-007', () => {
  const words: [string, number][] = [
    ['ek', 1], ['do', 2], ['teen', 3], ['char', 4], ['paanch', 5],
    ['chhe', 6], ['saat', 7], ['aath', 8], ['nau', 9], ['das', 10],
  ];
  for (const [w, v] of words) {
    it(`[REQ-007] number word "${w}" = ${v}`, () => {
      expect(num(w)).toEqual({ value: v, consumed: 1 });
    });
  }

  it('[REQ-007] Devanagari words 1-10', () => {
    const dev = ['एक', 'दो', 'तीन', 'चार', 'पाँच', 'छह', 'सात', 'आठ', 'नौ', 'दस'];
    dev.forEach((w, i) => expect(num(w)?.value).toBe(i + 1));
  });

  it('[REQ-007] tens: bees 20, pachaas 50', () => {
    expect(num('bees')?.value).toBe(20);
    expect(num('pachaas')?.value).toBe(50);
  });

  it('[REQ-007] bare sau is 100', () => {
    expect(num('sau')).toEqual({ value: 100, consumed: 1 });
  });

  it('[REQ-007] do sau is 200 and paanch sau is 500 (two tokens)', () => {
    expect(num('do sau')).toEqual({ value: 200, consumed: 2 });
    expect(num('paanch sau')).toEqual({ value: 500, consumed: 2 });
  });

  it('[REQ-007] Devanagari multiplier: दो सौ is 200', () => {
    expect(num('दो सौ')?.value).toBe(200);
  });

  it('[REQ-007] ASCII and Devanagari digits: 200, २००', () => {
    expect(num('200')).toEqual({ value: 200, consumed: 1 });
    expect(num('२००')).toEqual({ value: 200, consumed: 1 });
    expect(parseNumber(['२००'], 0)?.value).toBe(200);
  });

  it('[REQ-007] Marathi don is 2', () => {
    expect(num('don')?.value).toBe(2);
    expect(num('दोन')?.value).toBe(2);
  });

  it('[REQ-007] starts at the given index and returns null when no number', () => {
    expect(parseNumber(['rohan', 'teen'], 1)?.value).toBe(3);
    expect(parseNumber(['rohan', 'teen'], 0)).toBeNull();
    expect(parseNumber([], 0)).toBeNull();
    expect(parseNumber(['ek'], 5)).toBeNull();
    expect(parseNumber(['ek'], -1)).toBeNull();
  });

  it('[REQ-007] prototype keys are not numbers', () => {
    expect(parseNumber(['constructor'], 0)).toBeNull();
    expect(parseNumber(['toString'], 0)).toBeNull();
  });
});
