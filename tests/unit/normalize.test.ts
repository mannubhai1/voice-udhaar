import { describe, it, expect } from 'vitest';
import { normalize } from '../../src/parser/normalize';

describe('REQ-008', () => {
  it('[REQ-008] lowercases Latin text', () => {
    expect(normalize('ROHAN Ke Naam')).toBe('rohan ke naam');
  });

  it('[REQ-008] converts Devanagari digits to ASCII', () => {
    expect(normalize('२०० रुपये')).toBe('200 रुपये');
    expect(normalize('१२३४५६७८९०')).toBe('1234567890');
  });

  it('[REQ-008] strips punctuation but keeps comma', () => {
    expect(normalize('teen, shikanji!?.')).toBe('teen, shikanji');
  });

  it('[REQ-008] splits ₹200 into "₹ 200"', () => {
    expect(normalize('₹200')).toBe('₹ 200');
    expect(normalize('paid ₹200 today')).toBe('paid ₹ 200 today');
  });

  it('[REQ-008] collapses whitespace and trims', () => {
    expect(normalize('  teen   shikanji \n ')).toBe('teen shikanji');
  });

  it('[REQ-008] applies NFC', () => {
    expect(normalize('e\u0301')).toBe('\u00e9');
  });

  it('[REQ-008] is idempotent on examples', () => {
    for (const s of ['Rohan ke naam pe 3 shikanji add karo', '₹200!!', 'तीन शिकंजी, एक सैंडविच', '  ', '']) {
      expect(normalize(normalize(s))).toBe(normalize(s));
    }
  });

  it('[REQ-008] empty and punctuation-only input gives empty string', () => {
    expect(normalize('')).toBe('');
    expect(normalize('?!.')).toBe('');
  });
});
