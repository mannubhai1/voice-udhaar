// @Tag("voice-udhaar") @Tag("REQ-024")
// Traceability: REQ-024 -> DES-008 -> TSK-7.5
import { describe, it, expect } from 'vitest';
import fc from 'fast-check';
import { todayRecords } from '../../src/ledger/balance';
import type { Entry, Payment, RecordStatus } from '../../src/ledger/types';

const status = fc.constantFrom<RecordStatus>('active', 'deleted');
const DAY = 86_400_000;
const BASE = new Date(2024, 0, 1).getTime();

const scenario = fc
  .record({
    now: fc.integer({ min: BASE, max: BASE + 400 * DAY }),
    specs: fc.array(
      fc.record({
        isPayment: fc.boolean(),
        // offsets within +/- 3 days of now, in ms (covers day boundaries)
        offset: fc.integer({ min: -3 * DAY, max: 3 * DAY }),
        status,
      }),
      { maxLength: 30 },
    ),
  })
  .map(({ now, specs }) => {
    const entries: Entry[] = [];
    const payments: Payment[] = [];
    specs.forEach((s, i) => {
      const base = { id: `r${i}`, customerId: 'c1', amount: 10, timestamp: now + s.offset, status: s.status };
      if (s.isPayment) payments.push(base);
      else entries.push({ ...base, items: [] });
    });
    return { now, entries, payments };
  });

describe('REQ-024', () => {
  it("Feature: voice-udhaar, Property 24: today's list contains exactly today's records (REQ-024.1)", () => {
    fc.assert(
      fc.property(scenario, ({ now, entries, payments }) => {
        const result = todayRecords(now, entries, payments);
        const day = new Date(now).toDateString();
        const expectedIds = [...entries, ...payments]
          .filter((r) => new Date(r.timestamp).toDateString() === day)
          .map((r) => r.id)
          .sort();
        expect(result.map((r) => r.record.id).sort()).toEqual(expectedIds);
        for (let i = 1; i < result.length; i++) {
          expect(result[i - 1].record.timestamp).toBeLessThanOrEqual(result[i].record.timestamp);
        }
        for (const r of result) {
          expect(r.kind).toBe(payments.includes(r.record as Payment) ? 'payment' : 'entry');
        }
      }),
      { numRuns: 200 },
    );
  });
});
