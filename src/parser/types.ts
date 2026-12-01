// DES-006 Parser types (REQ-006, REQ-010, REQ-011, REQ-012). Pure data shapes, no browser access.
import type { Customer, Entry, MenuItem, OrderLine, Payment } from '../ledger/types';

/** Dialogue states the parser cares about (mirrors DES-010 state names). */
export type ParserDialogueState = 'idle' | 'listening' | 'confirming' | 'disambiguating';

export interface ParserContext {
  menu: MenuItem[];
  customers: Customer[];
  entries: Entry[];
  payments: Payment[];
  /** Epoch ms, injected. The parser never reads the clock. */
  now: number;
  dialogueState: ParserDialogueState;
}

/**
 * Customer reference extracted from text.
 * `ambiguous.candidates` holds customer ids (the dialogue machine maps them to CHOOSE events).
 */
export type CustomerRef =
  | { status: 'resolved'; customerId: string }
  | { status: 'ambiguous'; candidates: string[] }
  /** `spoken` is Roman (English); `original` holds the Devanagari text when the name was spoken in it. */
  | { status: 'unknown'; spoken: string; original?: string }
  | { status: 'missing' };

/** One parsed order line. Unit price always comes from the supplied menu (REQ-012.6). */
export type ParsedLine = OrderLine;

export type UnknownReason = 'unknown_item' | 'missing_customer' | 'missing_amount';

/**
 * Intent union. Later tasks extend it by adding members here (balance_query, payment,
 * undo_last, new_customer, add_menu_item) and optional fields such as `duplicate`.
 * Consumers must switch on `kind` and keep a default branch.
 */
export type AddOrderIntent = {
  kind: 'add_order';
  customer: CustomerRef;
  lines: ParsedLine[];
  quantityAssumed: boolean;
  duplicate?: { minutes: number };
};
export type BalanceQueryIntent = { kind: 'balance_query'; customer: CustomerRef };
/** REQ-014: `amount` is null when no amount was spoken. */
export type PaymentIntent = { kind: 'payment'; customer: CustomerRef; amount: number | null };
/** REQ-015: remove the newest active record (after confirmation). */
export type UndoLastIntent = { kind: 'undo_last' };
/** REQ-017: register a new customer; `name` is the text after the command words. */
export type NewCustomerIntent = { kind: 'new_customer'; name: string; synonyms?: string[] };
/** REQ-017: add a menu item with a price (whole rupees, > 0). */
export type AddMenuItemIntent = { kind: 'add_menu_item'; name: string; price: number; synonyms?: string[] };
export type ConfirmYesIntent = { kind: 'confirm_yes' };
/** Also produced for cancel words in confirming/disambiguating states. */
export type ConfirmNoIntent = { kind: 'confirm_no' };
export type UnknownIntent = {
  kind: 'unknown';
  text: string;
  reason?: UnknownReason;
  unmatched?: string;
};

export type Intent = AddOrderIntent | BalanceQueryIntent | PaymentIntent | UndoLastIntent | NewCustomerIntent | AddMenuItemIntent | ConfirmYesIntent | ConfirmNoIntent | UnknownIntent;
export type IntentKind = Intent['kind'];
