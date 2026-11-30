// DES-003 Normalizer (REQ-008, REQ-007). Pure and idempotent.
import { lexicon } from '../lang';
import type { MergedLexicon } from '../lang';

/**
 * NFC, lowercase Latin, Devanagari digits to ASCII, strip punctuation except "," and "₹",
 * split "₹200" to "₹ 200", collapse whitespace, trim.
 */
export function normalize(text: string, lang: MergedLexicon = lexicon): string {
  let s = text.normalize('NFC').toLowerCase();
  // Zero-width joiners and spaces carry no meaning for matching.
  s = s.replace(/[\u200b-\u200d\ufeff]/g, '');
  // Devanagari digits (from the Language_File) to ASCII.
  let out = '';
  for (const ch of s) {
    const d = lang.devanagariDigits[ch];
    out += d === undefined ? ch : String(d);
  }
  // Keep letters, combining marks, numbers, whitespace, "," and "₹"; everything else becomes a space.
  out = out.replace(/[^\p{L}\p{M}\p{N}\s,₹]/gu, ' ');
  // Surround the currency sign with spaces ("₹200" -> "₹ 200").
  out = out.replace(/₹/g, ' ₹ ');
  return out.replace(/\s+/g, ' ').trim();
}
