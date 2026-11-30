import type { Entry, OrderLine, Payment } from './types';

/** Sum of quantity * unitPrice over the lines (REQ-003.4). */
export function orderAmount(items: Pick<OrderLine, 'quantity' | 'unitPrice'>[]): number {
  return items.reduce((sum, line) => sum + line.quantity * line.unitPrice, 0);
}

/** Active entry amounts minus active payment amounts for one customer (REQ-003.1, 003.2). */
export function balance(customerId: string, entries: Entry[], payments: Payment[]): number {
  const owed = entries
    .filter((e) => e.customerId === customerId && e.status === 'active')
    .reduce((sum, e) => sum + e.amount, 0);
  const paid = payments
    .filter((p) => p.customerId === customerId && p.status === 'active')
    .reduce((sum, p) => sum + p.amount, 0);
  return owed - paid;
}

export type LedgerRecord =
  | { kind: 'entry'; record: Entry }
  | { kind: 'payment'; record: Payment };

/**
 * Newest `n` records (default 5) of one customer across entries and payments, newest first.
 * Includes payments and deleted records (REQ-013.2). Ties keep entries before payments.
 */
export function lastRecords(
  customerId: string,
  entries: Entry[],
  payments: Payment[],
  n = 5,
): LedgerRecord[] {
  const all: LedgerRecord[] = [
    ...entries.filter((e) => e.customerId === customerId).map((record) => ({ kind: 'entry' as const, record })),
    ...payments.filter((p) => p.customerId === customerId).map((record) => ({ kind: 'payment' as const, record })),
  ];
  return all.sort((a, b) => b.record.timestamp - a.record.timestamp).slice(0, Math.max(0, n));
}

/**
 * Newest active record across entries and payments (REQ-015.1), or null when none is active.
 * Ties on timestamp keep entries before payments.
 */
export function undoTarget(entries: Entry[], payments: Payment[]): LedgerRecord | null {
  let best: LedgerRecord | null = null;
  for (const record of entries) {
    if (record.status === 'active' && (best === null || record.timestamp > best.record.timestamp)) {
      best = { kind: 'entry', record };
    }
  }
  for (const record of payments) {
    if (record.status === 'active' && (best === null || record.timestamp > best.record.timestamp)) {
      best = { kind: 'payment', record };
    }
  }
  return best;
}

/** Start of the local calendar day containing `ms`. */
function startOfLocalDay(ms: number): number {
  const d = new Date(ms);
  return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
}

/**
 * Entries and payments recorded on the local calendar day of `now` (REQ-024.1), oldest first.
 * Includes deleted records so they can be shown labelled. Ties keep entries before payments.
 * Pure: `now` is injected.
 */
export function todayRecords(now: number, entries: Entry[], payments: Payment[]): LedgerRecord[] {
  const start = startOfLocalDay(now);
  const d = new Date(start);
  const end = new Date(d.getFullYear(), d.getMonth(), d.getDate() + 1).getTime();
  const all: LedgerRecord[] = [
    ...entries.map((record) => ({ kind: 'entry' as const, record })),
    ...payments.map((record) => ({ kind: 'payment' as const, record })),
  ];
  return all
    .filter((r) => r.record.timestamp >= start && r.record.timestamp < end)
    .sort((a, b) => a.record.timestamp - b.record.timestamp);
}
