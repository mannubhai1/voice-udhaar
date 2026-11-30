// DES-014 Reply templates (REQ-004, REQ-007, REQ-009, REQ-012). Pure: no browser access.
//
// To add a reply: (1) add the key and its params to ReplyParams, (2) add an entry to
// TEMPLATES. Required params are derived from the {placeholders} in the template text,
// so nothing else needs updating.

import type { ReplyTemplate } from './types';

/** Params per reply key. `Record<string, never>` means the key takes no params. */
export interface ReplyParams {
  orderReadback: {
    customer: string;
    itemsText: string;
    amount: number | string;
    balance: number | string;
    /** When true, the quantityAssumed note is appended (REQ-007). Optional, not a placeholder. */
    quantityAssumed?: boolean;
  };
  quantityAssumed: Record<string, never>;
  rejected: Record<string, never>;
  repeatQuestion: Record<string, never>;
  listening: Record<string, never>;
  balanceReply: { customer: string; balance: number | string };
  paymentReadback: {
    customer: string;
    amount: number | string;
    balance: number | string;
  };
  duplicateWarning: { customer: string; minutes: number | string };
  undoEntryReadback: { customer: string; itemsText: string; amount: number | string };
  undoPaymentReadback: { customer: string; amount: number | string };
  nothingToRemove: Record<string, never>;
  newCustomerPrompt: Record<string, never>;
  newCustomerReadback: { name: string };
  addMenuReadback: { name: string; price: number | string };
  alreadyExists: { name: string };
  unknownItem: { menuNames: string };
  askCustomer: Record<string, never>;
  askAmount: Record<string, never>;
  silence: Record<string, never>;
  lowConfidence: { text: string };
  disambiguate: { a: string; b: string };
  saved: Record<string, never>;
}

export type ReplyKeyName = keyof ReplyParams;

export interface RenderedReply {
  /** English text shown on screen. */
  text: string;
  /** English text for speech synthesis (currency spelled out). */
  spoken: string;
}

type TemplateDef = Required<ReplyTemplate>;

const TEMPLATES: Record<ReplyKeyName, TemplateDef> = {
  orderReadback: {
    text: '{customer}, {itemsText}, ₹{amount}. Total due ₹{balance}. Is that right?',
    spoken: '{customer}, {itemsText}, {amount} rupees. Total due {balance} rupees. Is that right?',
  },
  quantityAssumed: {
    text: 'Assuming quantity 1.',
    spoken: 'Assuming quantity 1.',
  },
  rejected: {
    text: 'Please say that again.',
    spoken: 'Please say that again.',
  },
  repeatQuestion: {
    text: 'Could you say that again?',
    spoken: 'Could you say that again?',
  },
  listening: {
    text: 'Listening…',
    spoken: 'Listening',
  },
  balanceReply: {
    text: '{customer} owes ₹{balance} in total.',
    spoken: '{customer} owes {balance} rupees in total.',
  },
  paymentReadback: {
    text: '{customer} paid ₹{amount}. Total due ₹{balance}. Is that right?',
    spoken: '{customer} paid {amount} rupees. Total due {balance} rupees. Is that right?',
  },
  duplicateWarning: {
    text: 'You added this same order for {customer} {minutes} minutes ago. Add it again?',
    spoken: 'You added this same order for {customer} {minutes} minutes ago. Add it again?',
  },
  undoEntryReadback: {
    text: "Remove {customer}'s {itemsText}, ₹{amount}?",
    spoken: "Remove {customer}'s {itemsText}, {amount} rupees?",
  },
  undoPaymentReadback: {
    text: "Remove {customer}'s payment of ₹{amount}?",
    spoken: "Remove {customer}'s payment of {amount} rupees?",
  },
  nothingToRemove: {
    text: 'There is nothing to remove.',
    spoken: 'There is nothing to remove.',
  },
  newCustomerPrompt: {
    text: 'Create a new customer?',
    spoken: 'Create a new customer?',
  },
  newCustomerReadback: {
    text: 'Create new customer {name}?',
    spoken: 'Create new customer {name}?',
  },
  addMenuReadback: {
    text: 'Add {name} to the menu at ₹{price}?',
    spoken: 'Add {name} to the menu at {price} rupees?',
  },
  alreadyExists: {
    text: '{name} already exists.',
    spoken: '{name} already exists.',
  },
  unknownItem: {
    text: "That item isn't on the menu. Available: {menuNames}",
    spoken: "That item isn't on the menu. Available: {menuNames}",
  },
  askCustomer: {
    text: 'Which customer? Please say the name.',
    spoken: 'Which customer? Please say the name.',
  },
  askAmount: {
    text: 'How many rupees? Please say the amount.',
    spoken: 'How many rupees? Please say the amount.',
  },
  silence: {
    text: "Didn't catch that. Tap the mic and try again.",
    spoken: "Didn't catch that. Tap the mic and try again.",
  },
  lowConfidence: {
    text: 'I heard: {text}. Is that right?',
    spoken: 'I heard: {text}. Is that right?',
  },
  disambiguate: {
    text: '{a} or {b}?',
    spoken: '{a} or {b}?',
  },
  saved: {
    text: 'Saved.',
    spoken: 'Saved.',
  },
};

/** True under vitest/jest (NODE_ENV or Vite MODE === 'test'). */
function isTestMode(): boolean {
  try {
    const mode = (import.meta as unknown as { env?: { MODE?: string } }).env?.MODE;
    if (mode === 'test') return true;
  } catch {
    /* import.meta.env unavailable */
  }
  return typeof process !== 'undefined' && process.env?.NODE_ENV === 'test';
}

const PLACEHOLDER = /\{(\w+)\}/g;

function fill(
  text: string,
  params: Record<string, unknown>,
  key: string,
  strict: boolean,
): string {
  return text.replace(PLACEHOLDER, (_m, name: string) => {
    const v = params[name];
    if (v === undefined || v === null) {
      if (strict) throw new Error(`renderReply('${key}'): missing param '${name}'`);
      return '';
    }
    return String(v);
  });
}

type ParamsArg<K extends ReplyKeyName> = ReplyParams[K] extends Record<string, never>
  ? [params?: ReplyParams[K], lang?: string]
  : [params: ReplyParams[K], lang?: string];

/**
 * Render a reply as English display text and English TTS text.
 * Missing params throw in test mode and become '' otherwise.
 * `lang` is accepted for DES-014 compatibility; replies are English only and ignore it.
 */
export function renderReply<K extends ReplyKeyName>(
  key: K,
  ...args: ParamsArg<K>
): RenderedReply {
  const params = (args[0] ?? {}) as Record<string, unknown>;
  const strict = isTestMode();
  const tpl = TEMPLATES[key];
  if (!tpl) throw new Error(`renderReply: unknown key '${String(key)}'`);

  let text = fill(tpl.text, params, key, strict);
  let spoken = fill(tpl.spoken, params, key, strict);

  if (key === 'orderReadback' && params.quantityAssumed === true) {
    const note = TEMPLATES.quantityAssumed;
    text = `${text} ${note.text}`;
    spoken = `${spoken} ${note.spoken}`;
  }
  return { text, spoken };
}
