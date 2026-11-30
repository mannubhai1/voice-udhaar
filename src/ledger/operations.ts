import { orderAmount } from './balance';
import type { Customer, Entry, Ledger, MenuItem, OrderLine, Payment } from './types';

/** A confirmed-order request: customer plus lines referencing menu items (REQ-012). */
export interface OrderDraftLine {
  menuItemId: string;
  quantity: number;
}

export interface OrderDraft {
  customerId: string;
  lines: OrderDraftLine[];
}

/** Next entry id, deterministic from `now` and existing ids (keeps commitOrder pure). */
function nextEntryId(ledger: Ledger, now: number): string {
  const used = new Set(ledger.entries.map((e) => e.id));
  let n = ledger.entries.length + 1;
  let id = `e-${now}-${n}`;
  while (used.has(id)) {
    n += 1;
    id = `e-${now}-${n}`;
  }
  return id;
}

/**
 * Returns a new Ledger with an active Entry appended (REQ-002.7, REQ-003.4, REQ-012).
 * Unit prices and names come from the ledger menu. Input is never mutated.
 * Throws if the customer or a menu item is unknown.
 */
export function commitOrder(ledger: Ledger, draft: OrderDraft, now: number): Ledger {
  if (!ledger.customers.some((c) => c.id === draft.customerId)) {
    throw new Error(`Unknown customer: ${draft.customerId}`);
  }
  const items: OrderLine[] = draft.lines.map((line) => {
    const menuItem = ledger.menu.find((m) => m.id === line.menuItemId);
    if (!menuItem) {
      throw new Error(`Unknown menu item: ${line.menuItemId}`);
    }
    return {
      menuItemId: menuItem.id,
      name: menuItem.name,
      quantity: line.quantity,
      unitPrice: menuItem.price,
    };
  });
  const entry: Entry = {
    id: nextEntryId(ledger, now),
    customerId: draft.customerId,
    items,
    amount: orderAmount(items),
    timestamp: now,
    status: 'active',
  };
  return { ...ledger, entries: [...ledger.entries, entry] };
}

export interface PaymentDraftInput {
  customerId: string;
  amount: number;
}
/**
 * Returns a new Ledger with an active Payment appended (REQ-014). Input is never mutated.
 * Throws if the customer is unknown or the amount is not a positive finite number.
 */
export function commitPayment(ledger: Ledger, draft: PaymentDraftInput, now: number): Ledger {
  if (!ledger.customers.some((c) => c.id === draft.customerId)) {
    throw new Error(`Unknown customer: ${draft.customerId}`);
  }
  if (!Number.isFinite(draft.amount) || draft.amount <= 0) {
    throw new Error(`Invalid payment amount: ${draft.amount}`);
  }
  const used = new Set(ledger.payments.map((p) => p.id));
  let n = ledger.payments.length + 1;
  let id = `p-${now}-${n}`;
  while (used.has(id)) {
    n += 1;
    id = `p-${now}-${n}`;
  }
  const payment: Payment = {
    id,
    customerId: draft.customerId,
    amount: draft.amount,
    timestamp: now,
    status: 'active',
  };
  return { ...ledger, payments: [...ledger.payments, payment] };
}

/**
 * Returns a new Ledger where the referenced record has status 'deleted' and deletedAt = now (REQ-015.3).
 * The record stays in its list; all other records are unchanged. Input is never mutated.
 * Throws if the record does not exist.
 */
export function softDelete(ledger: Ledger, ref: { kind: 'entry' | 'payment'; id: string }, now: number): Ledger {
  const list = ref.kind === 'entry' ? ledger.entries : ledger.payments;
  if (!list.some((r) => r.id === ref.id)) {
    throw new Error(`Unknown ${ref.kind}: ${ref.id}`);
  }
  const mark = <T extends { id: string }>(r: T): T => (r.id === ref.id ? { ...r, status: 'deleted' as const, deletedAt: now } : r);
  return ref.kind === 'entry'
    ? { ...ledger, entries: ledger.entries.map(mark) }
    : { ...ledger, payments: ledger.payments.map(mark) };
}

/** Comparison key for setup names: NFC, lowercase, whitespace collapsed. */
function nameKey(text: string): string {
  return (text ?? '').normalize('NFC').toLowerCase().replace(/\s+/g, ' ').trim();
}

/** True when `name` equals (case insensitive, any script as typed) the name or a synonym of any item. */
function nameTaken(items: { name: string; synonyms: string[] }[], name: string): boolean {
  const k = nameKey(name);
  if (k === '') return false;
  return items.some((i) => [i.name, ...i.synonyms].some((n) => nameKey(n) === k));
}

/** REQ-017.4: the machine checks these before asking for confirmation. */
export function customerExists(customers: Customer[], name: string): boolean {
  return nameTaken(customers, name);
}
export function menuItemExists(menu: MenuItem[], name: string): boolean {
  return nameTaken(menu, name);
}

/** Typed rejection from addCustomer / addMenuItem (REQ-017.4). */
export class DuplicateNameError extends Error {
  readonly kind: 'customer' | 'menu_item';
  readonly entityName: string;
  constructor(kind: 'customer' | 'menu_item', entityName: string) {
    super(`${kind} already exists: ${entityName}`);
    this.name = 'DuplicateNameError';
    this.kind = kind;
    this.entityName = entityName;
  }
}

function freshId(prefix: string, used: Set<string>, now: number, start: number): string {
  let n = start;
  let id = `${prefix}-${now}-${n}`;
  while (used.has(id)) {
    n += 1;
    id = `${prefix}-${now}-${n}`;
  }
  return id;
}

/**
 * Returns a new Ledger with the customer appended (REQ-017). Pure.
 * Throws DuplicateNameError when the name matches an existing customer name or synonym; Error on an empty name.
 */
export function addCustomer(ledger: Ledger, name: string, now: number): Ledger {
  const clean = (name ?? '').normalize('NFC').replace(/\s+/g, ' ').trim();
  if (clean === '') throw new Error('Empty customer name');
  if (customerExists(ledger.customers, clean)) throw new DuplicateNameError('customer', clean);
  const id = freshId('cust', new Set(ledger.customers.map((c) => c.id)), now, ledger.customers.length + 1);
  return { ...ledger, customers: [...ledger.customers, { id, name: clean, synonyms: [] }] };
}

/**
 * Returns a new Ledger with the menu item appended (REQ-017). Pure.
 * Throws DuplicateNameError on an existing name or synonym; Error on an empty name or a non-positive price.
 */
export function addMenuItem(ledger: Ledger, item: { name: string; price: number }, now: number): Ledger {
  const clean = (item.name ?? '').normalize('NFC').replace(/\s+/g, ' ').trim();
  if (clean === '') throw new Error('Empty menu item name');
  if (!Number.isFinite(item.price) || item.price <= 0) throw new Error(`Invalid price: ${item.price}`);
  if (menuItemExists(ledger.menu, clean)) throw new DuplicateNameError('menu_item', clean);
  const id = freshId('item', new Set(ledger.menu.map((m) => m.id)), now, ledger.menu.length + 1);
  return { ...ledger, menu: [...ledger.menu, { id, name: clean, price: item.price, synonyms: [] }] };
}
