// DES-002 Language_File types. Pure data shapes; no browser access (REQ-009).

export type CommandKey =
  | 'yes'
  | 'no'
  | 'delete'
  | 'balanceQuery'
  | 'paymentVerb'
  | 'newCustomer'
  | 'addMenu'
  | 'addOrder'
  | 'cancel';

export type Commands = Record<CommandKey, string[]>;

export const COMMAND_KEYS: readonly CommandKey[] = [
  'yes',
  'no',
  'delete',
  'balanceQuery',
  'paymentVerb',
  'newCustomer',
  'addMenu',
  'addOrder',
  'cancel',
];

/** Reply template with placeholders such as {customer}. Filled in by lang/replies.ts (TSK-010). */
export interface ReplyTemplate {
  text: string;
  spoken?: string;
}

export type ReplyKey = string;

export interface LanguagePack {
  code: 'hi' | 'en' | 'mr' | string;
  /** Number words 1-10 and tens, in every script, lowercase. e.g. 'ek','एक','one' -> 1. */
  numberWords: Record<string, number>;
  /** Multiplier words. 'sau','सौ' -> 100. A bare multiplier means 1 * multiplier. */
  numberMultipliers: Record<string, number>;
  /** '०'..'९' -> 0..9 */
  devanagariDigits: Record<string, number>;
  commands: Commands;
  /** 'aur','और','and',',' */
  connectors: string[];
  /** 'rupaye','rupees','रुपये','₹' */
  currencyUnits: string[];
  /** 'ke','naam','pe','mein','ne', ... */
  fillerWords: string[];
  /** Optional here; populated by TSK-010 (lang/replies.ts). */
  replies?: Record<ReplyKey, ReplyTemplate>;
}

/** All packs merged into one structure so the parser never branches on language. */
export interface MergedLexicon {
  numberWords: Record<string, number>;
  numberMultipliers: Record<string, number>;
  devanagariDigits: Record<string, number>;
  commands: Commands;
  connectors: string[];
  currencyUnits: string[];
  fillerWords: string[];
  replies: Record<ReplyKey, ReplyTemplate>;
}

export interface Language_File {
  packs: LanguagePack[];
}
