// DES-010 Dialogue state machine (REQ-010, REQ-012, REQ-020, REQ-021).
// Pure, total and deterministic: no browser APIs, no clock, no mutation of inputs.
import { findDuplicate } from '../parser/parse';
import { hasDevanagari, transliterateToRoman } from '../parser/translit';
import { customerExists, menuItemExists } from '../ledger/operations';
import { balance, lastRecords, orderAmount, undoTarget } from '../ledger/balance';
import type { OrderLine } from '../ledger/types';
import type {
  AddMenuItemIntent,
  AddOrderIntent,
  BalanceQueryIntent,
  Intent,
  NewCustomerIntent,
  PaymentIntent,
} from '../parser/types';
import type {
  DialogueEvent,
  DialogueState,
  Effect,
  MachineContext,
  PendingAction,
  TransitionResult,
} from './types';

export const CONFIDENCE_THRESHOLD = 0.6;

/**
 * Confidence rule (REQ-020.2, REQ-020.5): undefined, 0 and NaN count as meeting the threshold
 * (the recognizer did not report a usable value); otherwise c >= 0.6.
 */
export function meetsThreshold(c?: number): boolean {
  if (c === undefined || c === 0 || Number.isNaN(c)) return true;
  return c >= CONFIDENCE_THRESHOLD;
}

const IDLE: DialogueState = { name: 'idle' };

function stay(state: DialogueState): TransitionResult {
  return { state, effects: [] };
}

function speak(replyKey: Extract<Effect, { type: 'speak' }>['replyKey'], params = {}): Effect {
  return { type: 'speak', replyKey, params };
}

function repeatQuestion(state: DialogueState): TransitionResult {
  return { state, effects: [speak('repeatQuestion')] };
}

type CustomerIntent = AddOrderIntent | PaymentIntent | BalanceQueryIntent;

/** REQ-018: ambiguous customer -> disambiguating, holding the intent so a choice can resume it. */
function startDisambiguation(intent: CustomerIntent, ctx: MachineContext): TransitionResult | null {
  const ref = intent.customer;
  if (ref.status !== 'ambiguous') return null;
  const candidates = ref.candidates
    .map((id) => ctx.customers.find((c) => c.id === id))
    .filter((c): c is NonNullable<typeof c> => c !== undefined);
  if (candidates.length < 2) return null;
  return {
    state: { name: 'disambiguating', intent, candidates },
    effects: [speak('disambiguate', { a: candidates[0].name, b: candidates[1].name })],
  };
}

function titleCase(s: string): string {
  return /^[a-z]/.test(s) ? s[0].toUpperCase() + s.slice(1) : s;
}

/** REQ-011: unknown customer on an order/payment -> ask to create, remembering the intent. */
function startNewCustomerPrompt(intent: AddOrderIntent | PaymentIntent): TransitionResult | null {
  const ref = intent.customer;
  if (ref.status !== 'unknown') return null;
  if (intent.kind === 'add_order' && intent.lines.length === 0) return null;
  const name = titleCase(transliterateToRoman(ref.spoken.trim()));
  if (name === '') return null;
  const synonyms = ref.original !== undefined ? [ref.original] : undefined;
  const pending: PendingAction = { kind: 'new_customer', name, ...(synonyms ? { synonyms } : {}), thenResume: intent };
  return { state: { name: 'confirming', pending }, effects: [speak('newCustomerPrompt')] };
}

/** Copy of the intent bound to a concrete customer; the duplicate flag is recomputed for orders. */
function withCustomer(intent: Intent, customerId: string, ctx: MachineContext): Intent {
  if (intent.kind !== 'add_order' && intent.kind !== 'payment' && intent.kind !== 'balance_query') return intent;
  const customer = { status: 'resolved' as const, customerId };
  if (intent.kind !== 'add_order') return { ...intent, customer };
  const { duplicate: _old, ...rest } = intent;
  void _old;
  const resumed: AddOrderIntent = { ...rest, customer };
  const dup = findDuplicate(
    { customerId, lines: resumed.lines.map((l) => ({ menuItemId: l.menuItemId, quantity: l.quantity })) },
    ctx.entries,
    ctx.now,
  );
  if (dup) resumed.duplicate = dup;
  return resumed;
}

function onChoose(state: DialogueState, customerId: string, ctx: MachineContext): TransitionResult {
  if (state.name !== 'disambiguating') return state.name === 'confirming' ? repeatQuestion(state) : stay(state);
  if (!state.intent || !state.candidates.some((c) => c.id === customerId)) return repeatQuestion(state);
  return onIntent(IDLE, withCustomer(state.intent, customerId, ctx), ctx);
}

/** Build confirming(order, final) with its read-back for a resolved add_order intent. */
function startOrder(intent: AddOrderIntent, ctx: MachineContext): TransitionResult | null {
  const gated = startDisambiguation(intent, ctx) ?? startNewCustomerPrompt(intent);
  if (gated) return gated;
  // REQ-019: no customer named -> ask for the name and stay idle.
  if (intent.customer.status === 'missing' && intent.lines.length > 0) {
    return { state: IDLE, effects: [speak('askCustomer')] };
  }
  if (intent.customer.status !== 'resolved' || intent.lines.length === 0) return null;
  const customerId = intent.customer.customerId;
  const customer = ctx.customers.find((c) => c.id === customerId);
  if (!customer) return null;

  // Names and unit prices come from the stored menu, not from the parsed text (REQ-012.6).
  const lines: OrderLine[] = [];
  for (const l of intent.lines) {
    const item = ctx.menu.find((m) => m.id === l.menuItemId);
    if (!item) return null;
    lines.push({ menuItemId: item.id, name: item.name, quantity: l.quantity, unitPrice: item.price });
  }

  const amount = orderAmount(lines);
  const draft = {
    customerId,
    lines: lines.map((l) => ({ menuItemId: l.menuItemId, quantity: l.quantity })),
  };
  // REQ-016: a recent identical order asks for a second confirmation before the read-back.
  if (intent.duplicate) {
    const minutes = intent.duplicate.minutes;
    const warning: PendingAction = {
      kind: 'order',
      order: draft,
      step: 'duplicate',
      quantityAssumed: intent.quantityAssumed,
      duplicateMinutes: minutes,
    };
    return {
      state: { name: 'confirming', pending: warning },
      effects: [speak('duplicateWarning', { customer: customer.name, minutes })],
    };
  }
  const pending: PendingAction = {
    kind: 'order',
    order: draft,
    step: 'final',
    quantityAssumed: intent.quantityAssumed,
  };
  const itemsText = lines.map((l) => `${l.quantity} ${l.name}`).join(', ');
  return {
    state: { name: 'confirming', pending },
    effects: [
      speak('orderReadback', {
        customer: customer.name,
        itemsText,
        amount,
        quantityAssumed: intent.quantityAssumed,
      }),
    ],
  };
}

/** REQ-013: answer a balance query and stay idle. No pending action, no confirmation. */
function answerBalance(intent: BalanceQueryIntent, ctx: MachineContext): TransitionResult {
  const ref = intent.customer;
  if (ref.status === 'resolved') {
    const customer = ctx.customers.find((c) => c.id === ref.customerId);
    if (customer) {
      const params = { customer: customer.name, balance: balance(customer.id, ctx.entries, ctx.payments) };
      return {
        state: IDLE,
        effects: [
          speak('balanceReply', params),
          { type: 'show', replyKey: 'balanceReply', params },
          { type: 'showRecords', customerId: customer.id, records: lastRecords(customer.id, ctx.entries, ctx.payments, 5) },
        ],
      };
    }
  }
  const gated = startDisambiguation(intent, ctx);
  if (gated) return gated;
  if (ref.status === 'missing') return { state: IDLE, effects: [speak('askCustomer')] };
  // Unknown or stale customer: ask again.
  return { state: IDLE, effects: [speak('repeatQuestion')] };
}
/** REQ-014: build confirming(payment) with a read-back. */
function startPayment(intent: PaymentIntent, ctx: MachineContext): TransitionResult {
  const ref = intent.customer;
  const gated = startDisambiguation(intent, ctx) ?? startNewCustomerPrompt(intent);
  if (gated) return gated;
  const customer =
    ref.status === 'resolved' ? ctx.customers.find((c) => c.id === ref.customerId) : undefined;
  const amount = intent.amount;
  // REQ-019: missing customer or amount -> ask for it and stay idle (customer first).
  if (ref.status === 'missing') return { state: IDLE, effects: [speak('askCustomer')] };
  if (customer && (amount === null || !Number.isFinite(amount) || amount <= 0)) {
    return { state: IDLE, effects: [speak('askAmount')] };
  }
  // Unknown or stale customer: ask again and stay idle.
  if (!customer || amount === null || !Number.isFinite(amount) || amount <= 0) {
    return { state: IDLE, effects: [speak('repeatQuestion')] };
  }
  const pending: PendingAction = { kind: 'payment', payment: { customerId: customer.id, amount } };
  return {
    state: { name: 'confirming', pending },
    effects: [speak('paymentReadback', { customer: customer.name, amount })],
  };
}
/** REQ-015: read back the newest active record for removal, or say there is nothing to remove. */
function startUndo(ctx: MachineContext): TransitionResult {
  const target = undoTarget(ctx.entries, ctx.payments);
  if (!target) return { state: IDLE, effects: [speak('nothingToRemove')] };
  const customerName = ctx.customers.find((c) => c.id === target.record.customerId)?.name ?? '';
  const pending: PendingAction = { kind: 'undo', target: { kind: target.kind, id: target.record.id } };
  const readback =
    target.kind === 'entry'
      ? speak('undoEntryReadback', {
          customer: customerName,
          itemsText: target.record.items.map((l) => `${l.quantity} ${l.name}`).join(', '),
          amount: target.record.amount,
        })
      : speak('undoPaymentReadback', { customer: customerName, amount: target.record.amount });
  return { state: { name: 'confirming', pending }, effects: [readback] };
}
/** REQ-017: read back a new customer, or say it already exists (checked before any confirmation). */
function startNewCustomer(intent: NewCustomerIntent, ctx: MachineContext): TransitionResult {
  const typed = intent.name.trim();
  const name = transliterateToRoman(typed).trim() || typed;
  if (name === '') return { state: IDLE, effects: [speak('repeatQuestion')] };
  if (customerExists(ctx.customers, name)) return { state: IDLE, effects: [speak('alreadyExists', { name })] };
  const synonyms = intent.synonyms && intent.synonyms.length > 0 ? intent.synonyms : undefined;
  const pending: PendingAction = { kind: 'new_customer', name, ...(synonyms ? { synonyms } : {}) };
  return { state: { name: 'confirming', pending }, effects: [speak('newCustomerReadback', { name })] };
}
/** REQ-017: read back a new menu item with its price, or say it already exists. */
function startAddMenuItem(intent: AddMenuItemIntent, ctx: MachineContext): TransitionResult {
  const typed = intent.name.trim();
  const roman = hasDevanagari(typed) ? transliterateToRoman(typed).trim().toLowerCase() : typed;
  const name = roman || typed;
  const price = intent.price;
  if (name === '' || !Number.isFinite(price) || price <= 0) return { state: IDLE, effects: [speak('repeatQuestion')] };
  if (menuItemExists(ctx.menu, name)) return { state: IDLE, effects: [speak('alreadyExists', { name })] };
  const synonyms = intent.synonyms && intent.synonyms.length > 0 ? intent.synonyms : undefined;
  const pending: PendingAction = { kind: 'add_menu_item', name, price, ...(synonyms ? { synonyms } : {}) };
  return { state: { name: 'confirming', pending }, effects: [speak('addMenuReadback', { name, price })] };
}
/** REQ-016: YES on the duplicate warning moves to the normal read-back. Null when the draft is stale. */
function duplicateToReadback(
  p: Extract<PendingAction, { kind: 'order' }>,
  ctx: MachineContext,
): TransitionResult | null {
  const customer = ctx.customers.find((c) => c.id === p.order.customerId);
  if (!customer || p.order.lines.length === 0) return null;
  const lines: OrderLine[] = [];
  for (const l of p.order.lines) {
    const item = ctx.menu.find((m) => m.id === l.menuItemId);
    if (!item) return null;
    lines.push({ menuItemId: item.id, name: item.name, quantity: l.quantity, unitPrice: item.price });
  }
  const amount = orderAmount(lines);
  const quantityAssumed = p.quantityAssumed === true;
  const pending: PendingAction = {
    kind: 'order',
    order: p.order,
    step: 'final',
    quantityAssumed: p.quantityAssumed,
  };
  return {
    state: { name: 'confirming', pending },
    effects: [
      speak('orderReadback', {
        customer: customer.name,
        itemsText: lines.map((l) => `${l.quantity} ${l.name}`).join(', '),
        amount,
        quantityAssumed,
      }),
    ],
  };
}

function onYes(state: DialogueState, ctx: MachineContext): TransitionResult {
  if (state.name === 'confirming') {
    const p = state.pending;
    if (p.kind === 'order' && p.step === 'duplicate') {
      return duplicateToReadback(p, ctx) ?? repeatQuestion(state);
    }
    // The only place a commit effect is produced (Property 17).
    if (p.kind === 'order' && p.step === 'final') {
      return { state: IDLE, effects: [{ type: 'commit', action: p }, { type: 'chime' }] };
    }
    if (p.kind === 'payment') {
      return { state: IDLE, effects: [{ type: 'commit', action: p }, { type: 'chime' }] };
    }
    if (p.kind === 'new_customer' || p.kind === 'add_menu_item') {
      return { state: IDLE, effects: [{ type: 'commit', action: p }, { type: 'chime' }] };
    }
    if (p.kind === 'undo') {
      return { state: IDLE, effects: [{ type: 'commit', action: p }, { type: 'chime' }] };
    }
    if (p.kind === 'low_confidence') {
      return { state: IDLE, effects: [{ type: 'redispatch', text: p.heard }] };
    }
    return repeatQuestion(state);
  }
  if (state.name === 'disambiguating') return repeatQuestion(state);
  return stay(state);
}

function onNo(state: DialogueState): TransitionResult {
  if (state.name === 'confirming' || state.name === 'disambiguating') {
    return { state: IDLE, effects: [speak('rejected')] };
  }
  return stay(state);
}

function onIntent(state: DialogueState, intent: Intent, ctx: MachineContext): TransitionResult {
  switch (intent.kind) {
    case 'confirm_yes':
      return onYes(state, ctx);
    case 'confirm_no':
      return onNo(state);
    case 'add_order':
      if (state.name === 'idle' || state.name === 'listening') {
        return startOrder(intent, ctx) ?? stay(state);
      }
      return repeatQuestion(state);
    case 'balance_query':
      if (state.name === 'idle' || state.name === 'listening') return answerBalance(intent, ctx);
      return repeatQuestion(state);
    case 'payment':
      if (state.name === 'idle' || state.name === 'listening') return startPayment(intent, ctx);
      return repeatQuestion(state);
    case 'undo_last':
      if (state.name === 'idle' || state.name === 'listening') return startUndo(ctx);
      return repeatQuestion(state);
    case 'new_customer':
      if (state.name === 'idle' || state.name === 'listening') return startNewCustomer(intent, ctx);
      return repeatQuestion(state);
    case 'add_menu_item':
      if (state.name === 'idle' || state.name === 'listening') return startAddMenuItem(intent, ctx);
      return repeatQuestion(state);
    case 'unknown':
      if (state.name === 'idle' || state.name === 'listening') {
        if (intent.reason === 'unknown_item') {
          const menuNames = ctx.menu.map((m) => m.name).join(', ');
          return { state: IDLE, effects: [speak('unknownItem', { menuNames })] };
        }
        if (intent.reason === 'missing_customer') return { state: IDLE, effects: [speak('askCustomer')] };
        if (intent.reason === 'missing_amount') return { state: IDLE, effects: [speak('askAmount')] };
        return stay(state);
      }
      return repeatQuestion(state);
    default:
      // Intents handled by later tasks. In confirming/disambiguating they are off-script.
      if (state.name === 'confirming' || state.name === 'disambiguating') return repeatQuestion(state);
      return stay(state);
  }
}

export function transition(
  state: DialogueState,
  event: DialogueEvent,
  ctx: MachineContext,
): TransitionResult {
  // Ignore transcripts while the app is speaking (REQ-020.6).
  if (event.type === 'FINAL_TRANSCRIPT' && ctx.speaking) return stay(state);

  const waiting = state.name === 'confirming' || state.name === 'disambiguating';

  switch (event.type) {
    case 'MIC_TAP':
      if (state.name === 'idle') return { state: { name: 'listening' }, effects: [{ type: 'startListening' }] };
      if (state.name === 'listening') return { state: IDLE, effects: [{ type: 'stopListening' }] };
      return stay(state);
    case 'MIC_STOP':
      if (state.name === 'listening') return { state: IDLE, effects: [{ type: 'stopListening' }] };
      return stay(state);
    case 'SILENCE_TIMEOUT':
      if (state.name === 'listening') return { state: IDLE, effects: [speak('silence')] };
      return stay(state);
    case 'YES':
      return onYes(state, ctx);
    case 'NO':
      return onNo(state);
    case 'INTENT':
      return onIntent(state, event.intent, ctx);
    case 'FINAL_TRANSCRIPT':
      if (state.name === 'idle' || state.name === 'listening') {
        if (meetsThreshold(event.confidence)) return { state, effects: [{ type: 'redispatch', text: event.text }] };
        // REQ-020.2: read the heard text back before acting on it.
        const pending: PendingAction = { kind: 'low_confidence', heard: event.text };
        return {
          state: { name: 'confirming', pending },
          effects: [speak('lowConfidence', { text: event.text })],
        };
      }
      return repeatQuestion(state);
    case 'CHOOSE':
      return onChoose(state, event.customerId, ctx);
    case 'TYPED_TEXT':
      // Raw text reaches the machine as INTENT (the hook parses first). Anything else
      // arriving while a question is open is off-script (REQ-021.5).
      return waiting ? repeatQuestion(state) : stay(state);
    default: {
      const _exhaustive: never = event;
      void _exhaustive;
      return stay(state);
    }
  }
}
