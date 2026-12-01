// REQ-011: Devanagari -> Roman transliteration so names reach the UI in English.
// Pure: no DOM, storage or clock. All character data lives in the Language_File (src/lang/translit.ts).
import {
  TRANSLIT_ANUSVARA,
  TRANSLIT_CHANDRABINDU,
  TRANSLIT_CONSONANTS,
  TRANSLIT_EXCEPTIONS,
  TRANSLIT_LABIALS,
  TRANSLIT_LOWERCASE_AFTER_NAME,
  TRANSLIT_MATRAS,
  TRANSLIT_NUKTA,
  TRANSLIT_NUKTA_MARK,
  TRANSLIT_PUNCTUATION,
  TRANSLIT_VIRAMA,
  TRANSLIT_VISARGA,
  TRANSLIT_VOWELS,
} from '../lang/translit';

const DEVANAGARI_RUN = /[\u0900-\u097F]+/g;
const DIGIT_ZERO = 0x0966;
const DIGIT_NINE = 0x096f;

/** One syllable: optional consonant(s), then a vowel. `inh` = the inherent "a" that may be deleted. */
interface Unit {
  c: string;
  v: string;
  nasal: string;
  cluster: boolean;
}

const INHERENT = 'inh';

const exceptions: Record<string, string> = {};
for (const [k, v] of Object.entries(TRANSLIT_EXCEPTIONS)) exceptions[k.normalize('NFC')] = v;

/** True when the text contains at least one Devanagari character. */
export function hasDevanagari(text: string): boolean {
  return /[\u0900-\u097F]/.test(text);
}

function wordToRoman(word: string): string {
  const known = exceptions[word];
  if (known !== undefined) return known;
  const chars = Array.from(word);
  const units: Unit[] = [];
  let pending = '';
  let pendingCluster = false;
  const flush = (): void => {
    if (pending !== '') units.push({ c: pending, v: '', nasal: '', cluster: pendingCluster });
    pending = '';
    pendingCluster = false;
  };
  for (let i = 0; i < chars.length; i++) {
    const ch = chars[i];
    const code = ch.codePointAt(0) ?? 0;
    if (ch in TRANSLIT_CONSONANTS) {
      let base = TRANSLIT_CONSONANTS[ch];
      if (chars[i + 1] === TRANSLIT_NUKTA_MARK) {
        base = TRANSLIT_NUKTA[ch] ?? base;
        i += 1;
      }
      if (chars[i + 1] === TRANSLIT_VIRAMA) {
        pending += base;
        pendingCluster = true;
        i += 1;
        continue;
      }
      units.push({ c: pending + base, v: INHERENT, nasal: '', cluster: pendingCluster });
      pending = '';
      pendingCluster = false;
    } else if (ch in TRANSLIT_VOWELS) {
      flush();
      units.push({ c: '', v: TRANSLIT_VOWELS[ch], nasal: '', cluster: false });
    } else if (ch in TRANSLIT_MATRAS) {
      flush();
      const last = units[units.length - 1];
      if (last && last.v === INHERENT) last.v = TRANSLIT_MATRAS[ch];
      else units.push({ c: '', v: TRANSLIT_MATRAS[ch], nasal: '', cluster: false });
    } else if (ch === TRANSLIT_ANUSVARA || ch === TRANSLIT_CHANDRABINDU) {
      flush();
      const last = units[units.length - 1];
      const next = chars[i + 1];
      if (last) last.nasal = next !== undefined && TRANSLIT_LABIALS.includes(next) ? 'm' : 'n';
    } else if (ch === TRANSLIT_VISARGA) {
      flush();
      const last = units[units.length - 1];
      if (last) last.nasal = 'h';
    } else if (ch === TRANSLIT_VIRAMA || ch === TRANSLIT_NUKTA_MARK) {
      // A stray virama or nukta carries no sound.
      continue;
    } else if (code >= DIGIT_ZERO && code <= DIGIT_NINE) {
      flush();
      units.push({ c: String(code - DIGIT_ZERO), v: '', nasal: '', cluster: false });
    } else if (TRANSLIT_PUNCTUATION.includes(ch)) {
      flush();
      units.push({ c: ' ', v: '', nasal: '', cluster: false });
    }
    // Any other Devanagari code point (om sign, accents, unassigned) is dropped.
  }
  flush();

  // Schwa deletion. The word-final "a" goes first, then medial ones right to left (VC_CV context).
  const lastUnit = units[units.length - 1];
  if (units.length > 1 && lastUnit.v === INHERENT && lastUnit.nasal === '') lastUnit.v = '';
  for (let i = units.length - 2; i >= 1; i--) {
    const u = units[i];
    const prev = units[i - 1];
    const next = units[i + 1];
    if (u.v !== INHERENT || u.nasal !== '' || u.cluster) continue;
    if (prev.v === '') continue;
    if (next.v === '' || next.c === '' || next.cluster) continue;
    u.v = '';
  }
  return units.map((u) => u.c + (u.v === INHERENT ? 'a' : u.v) + u.nasal).join('');
}

function upperFirst(word: string): string {
  return word === '' ? word : word[0].toUpperCase() + word.slice(1);
}

/**
 * Replace every Devanagari word with its Roman spelling, Title Case (for example "Amit" or "Sharma ji").
 * Text without Devanagari is returned unchanged. Pure and total.
 */
export function transliterateToRoman(text: string): string {
  const input = typeof text === 'string' ? text.normalize('NFC') : '';
  let out = '';
  let last = 0;
  DEVANAGARI_RUN.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = DEVANAGARI_RUN.exec(input)) !== null) {
    const gap = input.slice(last, m.index);
    out += gap;
    const roman = wordToRoman(m[0]);
    // A suffix such as "ji" stays lowercase when it directly follows another word.
    const afterName = /[\p{L}\p{N}]\s+$/u.test(out);
    out += TRANSLIT_LOWERCASE_AFTER_NAME.includes(roman) && afterName ? roman : upperFirst(roman);
    last = m.index + m[0].length;
  }
  return out + input.slice(last);
}
