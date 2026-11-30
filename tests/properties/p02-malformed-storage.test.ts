// @Tag("voice-udhaar") @Tag("REQ-002")
// Traceability: REQ-002 -> DES-009 -> TSK-2.7
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import fc from 'fast-check';
import { load, isValidLedger, STORAGE_KEY } from '../../src/storage/ledgerStore';
import { preloadLedger } from '../../src/ledger/preload';

let store: Map<string, string>;

beforeEach(() => {
  store = new Map();
  vi.stubGlobal('localStorage', {
    getItem: (k: string) => (store.has(k) ? (store.get(k) as string) : null),
    setItem: (k: string, v: string) => void store.set(k, v),
    removeItem: (k: string) => void store.delete(k),
    clear: () => store.clear(),
  });
});

afterEach(() => {
  vi.unstubAllGlobals();
});

const validJson = JSON.stringify(preloadLedger());

const truncated = fc
  .integer({ min: 0, max: validJson.length - 1 })
  .map((n) => validJson.slice(0, n));

const wrongVersion = fc
  .jsonValue()
  .filter((v) => v !== 1)
  .map((v) => JSON.stringify({ ...preloadLedger(), version: v }));

const wrongShape = fc
  .constantFrom('customers', 'menu', 'entries', 'payments')
  .chain((key) =>
    fc.jsonValue().map((v) => JSON.stringify({ ...preloadLedger(), [key]: v })),
  )
  .filter((s) => !isValidLedger(JSON.parse(s)));

const arbitraryJson = fc
  .jsonValue()
  .filter((v) => !isValidLedger(v))
  .map((v) => JSON.stringify(v));

const malformed = fc.oneof(
  fc.string(),
  fc.fullUnicodeString(),
  truncated,
  wrongVersion,
  wrongShape,
  arbitraryJson,
);

describe('REQ-002', () => {
  it('Feature: voice-udhaar, Property 2: Malformed storage resets to preload', () => {
    fc.assert(
      fc.property(malformed, (raw) => {
        fc.pre(!isValidLedger(safeParse(raw)));
        store.set(STORAGE_KEY, raw);
        let result: ReturnType<typeof load> | undefined;
        expect(() => {
          result = load();
        }).not.toThrow();
        expect(result?.resetNotice).toBe(true);
        expect(result?.ledger).toEqual(preloadLedger());
      }),
      { numRuns: 200 },
    );
  });
});

function safeParse(raw: string): unknown {
  try {
    return JSON.parse(raw);
  } catch {
    return undefined;
  }
}
