import { hi } from './hi';
import { en } from './en';
import { mr } from './mr';
import { COMMAND_KEYS } from './types';
import type { Commands, Language_File, LanguagePack, MergedLexicon } from './types';

export type {
  CommandKey,
  Commands,
  Language_File,
  LanguagePack,
  MergedLexicon,
  ReplyKey,
  ReplyTemplate,
} from './types';
export { COMMAND_KEYS } from './types';

/**
 * Register a language by adding its pack here. No parser change needed (REQ-009.3).
 */
export const languageFile: Language_File = { packs: [hi, en, mr] };

function unique(values: string[]): string[] {
  return Array.from(new Set(values.map((v) => v.normalize('NFC').toLowerCase())));
}

function mergeNumbers(
  target: Record<string, number>,
  source: Record<string, number>,
  label: string,
  code: string,
): void {
  for (const [rawKey, value] of Object.entries(source)) {
    const key = rawKey.normalize('NFC').toLowerCase();
    if (key in target && target[key] !== value) {
      throw new Error(`Language_File conflict in ${label}: "${key}" is ${target[key]} and ${value} (${code})`);
    }
    target[key] = value;
  }
}

/** Merge packs into one lexicon. Pure; throws only on conflicting number data (a data bug). */
export function mergePacks(packs: LanguagePack[]): MergedLexicon {
  const numberWords: Record<string, number> = {};
  const numberMultipliers: Record<string, number> = {};
  const devanagariDigits: Record<string, number> = {};
  const commands = {} as Commands;
  for (const k of COMMAND_KEYS) commands[k] = [];
  let connectors: string[] = [];
  let currencyUnits: string[] = [];
  let fillerWords: string[] = [];
  const replies: MergedLexicon['replies'] = {};

  for (const pack of packs) {
    mergeNumbers(numberWords, pack.numberWords, 'numberWords', pack.code);
    mergeNumbers(numberMultipliers, pack.numberMultipliers, 'numberMultipliers', pack.code);
    mergeNumbers(devanagariDigits, pack.devanagariDigits, 'devanagariDigits', pack.code);
    for (const k of COMMAND_KEYS) commands[k] = commands[k].concat(pack.commands[k]);
    connectors = connectors.concat(pack.connectors);
    currencyUnits = currencyUnits.concat(pack.currencyUnits);
    fillerWords = fillerWords.concat(pack.fillerWords);
    Object.assign(replies, pack.replies ?? {});
  }

  for (const k of COMMAND_KEYS) commands[k] = unique(commands[k]);

  return {
    numberWords,
    numberMultipliers,
    devanagariDigits,
    commands,
    connectors: unique(connectors),
    currencyUnits: unique(currencyUnits),
    fillerWords: unique(fillerWords),
    replies,
  };
}

/** The single lexicon the parser and dialogue machine read from. */
export const lexicon: MergedLexicon = mergePacks(languageFile.packs);
