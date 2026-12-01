// DES-010 Dialogue machine types (REQ-010, REQ-012, REQ-020, REQ-021). Pure data shapes.
// Later tasks add behaviour for the already-declared PendingAction members; no type changes needed.
import type { Customer, Entry, MenuItem, Payment } from '../ledger/types';
import type { LedgerRecord } from '../ledger/balance';
import type { OrderDraft } from '../ledger/operations';
import type { ReplyKeyName } from '../lang/replies';
import type { Intent } from '../parser/types';

/** Payment awaiting confirmation (REQ-014). */
export interface PaymentDraft {
  customerId: string;
  amount: number;
}

/** Points at a stored record (REQ-015). */
export interface RecordRef {
  kind: 'entry' | 'payment';
  id: string;
}

export type PendingAction =
  | {
      kind: 'order';
      order: OrderDraft;
      /** 'duplicate' = warning shown, 'final' = read-back shown (only final may commit). */
      step: 'duplicate' | 'final';
      /** Carried so the read-back can append the quantity-assumed note (REQ-007). */
      quantityAssumed?: boolean;
      /** Minutes since the matching earlier order, set when step is 'duplicate' (REQ-016). */
      duplicateMinutes?: number;
    }
  | { kind: 'payment'; payment: PaymentDraft }
  | { kind: 'undo'; target: RecordRef }
  | { kind: 'new_customer'; name: string; synonyms?: string[]; thenResume?: Intent }
  | { kind: 'add_menu_item'; name: string; price: number; synonyms?: string[] }
  | { kind: 'low_confidence'; heard: string };

/** Exactly four state names (REQ-021.1). */
export type DialogueState =
  | { name: 'idle' }
  | { name: 'listening' }
  | { name: 'confirming'; pending: PendingAction }
  | {
      name: 'disambiguating';
      /** The original intent, resumed with the chosen customer (REQ-018). Absent only in legacy states. */
      intent?: Intent;
      pending?: PendingAction;
      candidates: Customer[];
    };

export type DialogueStateName = DialogueState['name'];

export type DialogueEvent =
  | { type: 'MIC_TAP' }
  | { type: 'MIC_STOP' }
  | { type: 'SILENCE_TIMEOUT' }
  | { type: 'FINAL_TRANSCRIPT'; text: string; confidence?: number }
  | { type: 'TYPED_TEXT'; text: string }
  | { type: 'INTENT'; intent: Intent }
  | { type: 'YES' }
  | { type: 'NO' }
  | { type: 'CHOOSE'; customerId: string };

export type ReplyEffectParams = Record<string, string | number | boolean>;

export type Effect =
  | { type: 'speak'; replyKey: ReplyKeyName; params: ReplyEffectParams }
  | { type: 'show'; replyKey: ReplyKeyName; params: ReplyEffectParams }
  /** Last records shown under a balance answer (REQ-013.2). */
  | { type: 'showRecords'; customerId: string; records: LedgerRecord[] }
  | { type: 'commit'; action: PendingAction }
  | { type: 'chime' }
  /** Parse this text again with the current context and feed the intent back (REQ-020). */
  | { type: 'redispatch'; text: string }
  | { type: 'startListening' }
  | { type: 'stopListening' };

/** Everything the machine reads. Injected by the caller; the machine never reads the clock. */
export interface MachineContext {
  customers: Customer[];
  menu: MenuItem[];
  entries: Entry[];
  payments: Payment[];
  /** Epoch ms, injected. */
  now: number;
  /** True while the app is speaking; final transcripts are ignored (REQ-020.6). */
  speaking: boolean;
}

export interface TransitionResult {
  state: DialogueState;
  effects: Effect[];
}
