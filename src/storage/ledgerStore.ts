// DES-009 / REQ-002: localStorage persistence for the Ledger.
// Impure shell module. None of the exported functions throw.
import type { Ledger } from '../ledger/types';
import { preloadLedger } from '../ledger/preload';

export const STORAGE_KEY = 'voiceUdhaar.ledger.v1';
export const LEDGER_VERSION = 1;

export interface LoadResult {
  ledger: Ledger;
  resetNotice: boolean;
}

export type SaveResult = { ok: true } | { ok: false; warning: string };

export const SAVE_WARNING = 'Data save nahi ho paya. Ledger sirf is session mein rahega.';

type Obj = Record<string, unknown>;

function isObj(v: unknown): v is Obj {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}
function isNum(v: unknown): v is number {
  return typeof v === 'number' && Number.isFinite(v);
}
function isStr(v: unknown): v is string {
  return typeof v === 'string';
}
function isStrArr(v: unknown): v is string[] {
  return Array.isArray(v) && v.every(isStr);
}
function isStatus(v: unknown): boolean {
  return v === 'active' || v === 'deleted';
}
function deletedAtOk(o: Obj): boolean {
  return o.deletedAt === undefined || isNum(o.deletedAt);
}

function validCustomer(c: unknown): boolean {
  return isObj(c) && isStr(c.id) && isStr(c.name) && isStrArr(c.synonyms);
}
function validMenuItem(m: unknown): boolean {
  return isObj(m) && isStr(m.id) && isStr(m.name) && isNum(m.price) && isStrArr(m.synonyms);
}
function validLine(l: unknown): boolean {
  return (
    isObj(l) && isStr(l.menuItemId) && isStr(l.name) && isNum(l.quantity) && isNum(l.unitPrice)
  );
}
function validEntry(e: unknown): boolean {
  return (
    isObj(e) &&
    isStr(e.id) &&
    isStr(e.customerId) &&
    Array.isArray(e.items) &&
    e.items.every(validLine) &&
    isNum(e.amount) &&
    isNum(e.timestamp) &&
    isStatus(e.status) &&
    deletedAtOk(e)
  );
}
function validPayment(p: unknown): boolean {
  return (
    isObj(p) &&
    isStr(p.id) &&
    isStr(p.customerId) &&
    isNum(p.amount) &&
    isNum(p.timestamp) &&
    isStatus(p.status) &&
    deletedAtOk(p)
  );
}

/** Structural validator for a parsed value. */
export function isValidLedger(v: unknown): v is Ledger {
  return (
    isObj(v) &&
    v.version === LEDGER_VERSION &&
    Array.isArray(v.customers) &&
    v.customers.every(validCustomer) &&
    Array.isArray(v.menu) &&
    v.menu.every(validMenuItem) &&
    Array.isArray(v.entries) &&
    v.entries.every(validEntry) &&
    Array.isArray(v.payments) &&
    v.payments.every(validPayment)
  );
}

function getStorage(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

/** Empty storage -> preload; valid -> stored; unreadable/invalid -> preload + resetNotice. */
export function load(): LoadResult {
  let raw: string | null = null;
  try {
    raw = getStorage()?.getItem(STORAGE_KEY) ?? null;
  } catch {
    raw = null;
  }
  if (raw === null) return { ledger: preloadLedger(), resetNotice: false };
  try {
    const parsed: unknown = JSON.parse(raw);
    if (isValidLedger(parsed)) return { ledger: parsed, resetNotice: false };
  } catch {
    // fall through to reset
  }
  return { ledger: preloadLedger(), resetNotice: true };
}

/** Persists the ledger. On failure (quota, private mode) returns a non-blocking warning. */
export function save(ledger: Ledger): SaveResult {
  try {
    const storage = getStorage();
    if (!storage) return { ok: false, warning: SAVE_WARNING };
    storage.setItem(STORAGE_KEY, JSON.stringify(ledger));
    return { ok: true };
  } catch {
    return { ok: false, warning: SAVE_WARNING };
  }
}

/** Replaces stored data with a fresh Preload_Data ledger and returns it. */
export function resetToPreload(): Ledger {
  const ledger = preloadLedger();
  save(ledger);
  return ledger;
}
