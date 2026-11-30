import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { renderReply, type ReplyKeyName } from '../../src/lang/replies';

// Free text (names, items, menu lists, heard text) and numeric params (string or number).
const text = fc.stringMatching(/^[A-Za-z0-9\u0900-\u097F]{1,12}$/);
const num = fc.oneof(fc.integer({ min: 0, max: 10_000_000 }), fc.integer({ min: 0, max: 10_000_000 }).map(String));

// Every param each reply key takes (mirrors ReplyParams). Keys with no params map to {}.
const PARAM_ARBS: Record<ReplyKeyName, fc.Arbitrary<Record<string, string | number>>> = {
  orderReadback: fc.record({ customer: text, itemsText: text, amount: num, balance: num }),
  quantityAssumed: fc.constant({}),
  rejected: fc.constant({}),
  repeatQuestion: fc.constant({}),
  listening: fc.constant({}),
  balanceReply: fc.record({ customer: text, balance: num }),
  paymentReadback: fc.record({ customer: text, amount: num, balance: num }),
  duplicateWarning: fc.record({ customer: text, minutes: num }),
  undoEntryReadback: fc.record({ customer: text, itemsText: text, amount: num }),
  undoPaymentReadback: fc.record({ customer: text, amount: num }),
  nothingToRemove: fc.constant({}),
  newCustomerPrompt: fc.constant({}),
  newCustomerReadback: fc.record({ name: text }),
  addMenuReadback: fc.record({ name: text, price: num }),
  alreadyExists: fc.record({ name: text }),
  unknownItem: fc.record({ menuNames: text }),
  askCustomer: fc.constant({}),
  askAmount: fc.constant({}),
  silence: fc.constant({}),
  lowConfidence: fc.record({ text }),
  disambiguate: fc.record({ a: text, b: text }),
  saved: fc.constant({}),
};

// Reply keys currently defined in src/lang/replies.ts (TEMPLATES block).
function sourceKeys(): string[] {
  const src = readFileSync(resolve(__dirname, '../../src/lang/replies.ts'), 'utf8');
  const block = src.slice(src.indexOf('const TEMPLATES'), src.indexOf('/** True under vitest'));
  return [...block.matchAll(/^ {2}(\w+): \{/gm)].map((m) => m[1]);
}

describe('REQ-012', () => {
  it('Feature: voice-udhaar, Property 27: [REQ-012] generators cover every reply key in replies.ts', () => {
    // **Validates: Requirements 12.1, 12.2, 14.1, 14.2, 7.7, 4.7, 22.4**
    expect(sourceKeys().sort()).toEqual(Object.keys(PARAM_ARBS).sort());
  });

  for (const key of sourceKeys() as ReplyKeyName[]) {
    it(`Feature: voice-udhaar, Property 27: [REQ-012] '${key}' contains every supplied parameter`, () => {
      // **Validates: Requirements 12.1, 12.2, 14.1, 14.2, 7.7, 4.7, 22.4**
      fc.assert(
        fc.property(PARAM_ARBS[key], (params) => {
          const out = (renderReply as (k: string, p: unknown) => ReturnType<typeof renderReply>)(key, params);
          expect(out.text.length).toBeGreaterThan(0);
          for (const v of Object.values(params)) {
            const s = String(v);
            expect(out.text).toContain(s);
            expect(out.spoken).toContain(s);
          }
        }),
        { numRuns: 100 },
      );
    });
  }

  it('Feature: voice-udhaar, Property 27: [REQ-012] quantity-assumed note appears exactly when quantityAssumed is true', () => {
    // **Validates: Requirements 12.1, 12.2, 14.1, 14.2, 7.7, 4.7, 22.4**
    const note = renderReply('quantityAssumed');
    fc.assert(
      fc.property(PARAM_ARBS.orderReadback, fc.boolean(), (p, qa) => {
        const params = { ...(p as { customer: string; itemsText: string; amount: number | string; balance: number | string }), quantityAssumed: qa };
        const out = renderReply('orderReadback', params);
        expect(out.text.includes(note.text)).toBe(qa);
        expect(out.spoken.includes(note.spoken)).toBe(qa);
      }),
      { numRuns: 100 },
    );
  });
});
