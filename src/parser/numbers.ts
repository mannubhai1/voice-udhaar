// DES-004 Number parser (REQ-007). All words come from the Language_File lexicon.
import { lexicon } from '../lang';
import type { MergedLexicon } from '../lang';

export interface ParsedNumber {
  value: number;
  consumed: number;
}

function digitsToValue(token: string, lang: MergedLexicon): number | null {
  let s = '';
  for (const ch of token) {
    const d = lang.devanagariDigits[ch];
    if (d !== undefined) s += String(d);
    else if (ch >= '0' && ch <= '9') s += ch;
    else return null;
  }
  return s.length > 0 ? Number(s) : null;
}

function has(map: Record<string, number>, key: string): boolean {
  return Object.prototype.hasOwnProperty.call(map, key);
}

/** Value of one token as a base number (digit string or number word), or null. */
function baseValue(token: string, lang: MergedLexicon): number | null {
  const t = token.normalize('NFC').toLowerCase();
  const digits = digitsToValue(t, lang);
  if (digits !== null) return digits;
  return has(lang.numberWords, t) ? lang.numberWords[t] : null;
}

function multiplierValue(token: string | undefined, lang: MergedLexicon): number | null {
  if (token === undefined) return null;
  const t = token.normalize('NFC').toLowerCase();
  return has(lang.numberMultipliers, t) ? lang.numberMultipliers[t] : null;
}

/**
 * Parse a number starting at tokens[start]. Greedy longest match:
 * "<base> <multiplier>" (do sau = 200), bare "<multiplier>" (sau = 100), or "<base>".
 * Returns null when no number starts at `start`.
 */
export function parseNumber(
  tokens: string[],
  start: number,
  lang: MergedLexicon = lexicon,
): ParsedNumber | null {
  if (start < 0 || start >= tokens.length) return null;
  const first = tokens[start];
  const base = baseValue(first, lang);
  if (base !== null) {
    const mult = multiplierValue(tokens[start + 1], lang);
    if (mult !== null) return { value: base * mult, consumed: 2 };
    return { value: base, consumed: 1 };
  }
  const bare = multiplierValue(first, lang);
  if (bare !== null) return { value: bare, consumed: 1 };
  return null;
}
