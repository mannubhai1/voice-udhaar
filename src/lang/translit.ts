// Devanagari -> Roman data (REQ-011). Pure data only; the algorithm lives in src/parser/translit.ts.
// Roman output is plain ASCII lowercase Hinglish, as people write it in chat (Amit, Mannu, Sharma ji).

/** Consonants with their Roman value. The inherent vowel "a" is added by the algorithm. */
export const TRANSLIT_CONSONANTS: Record<string, string> = {
  'क': 'k', 'ख': 'kh', 'ग': 'g', 'घ': 'gh', 'ङ': 'n',
  'च': 'ch', 'छ': 'chh', 'ज': 'j', 'झ': 'jh', 'ञ': 'n',
  'ट': 't', 'ठ': 'th', 'ड': 'd', 'ढ': 'dh', 'ण': 'n',
  'त': 't', 'थ': 'th', 'द': 'd', 'ध': 'dh', 'न': 'n',
  'प': 'p', 'फ': 'ph', 'ब': 'b', 'भ': 'bh', 'म': 'm',
  'य': 'y', 'र': 'r', 'ल': 'l', 'ळ': 'l', 'व': 'v',
  'श': 'sh', 'ष': 'sh', 'स': 's', 'ह': 'h', 'ऩ': 'n', 'ऱ': 'r', 'ऴ': 'l',
};

/** Consonant + nukta (U+093C) overrides. */
export const TRANSLIT_NUKTA: Record<string, string> = {
  'क': 'q', 'ख': 'kh', 'ग': 'g', 'ज': 'z', 'ड': 'r', 'ढ': 'rh', 'फ': 'f',
};

/** Independent vowels. */
export const TRANSLIT_VOWELS: Record<string, string> = {
  'अ': 'a', 'आ': 'aa', 'इ': 'i', 'ई': 'i', 'उ': 'u', 'ऊ': 'u', 'ऋ': 'ri',
  'ए': 'e', 'ऐ': 'ai', 'ओ': 'o', 'औ': 'au', 'ऑ': 'o', 'ऍ': 'e', 'ऒ': 'o', 'ऎ': 'e',
};

/** Vowel signs (matras). */
export const TRANSLIT_MATRAS: Record<string, string> = {
  'ा': 'a', 'ि': 'i', 'ी': 'i', 'ु': 'u', 'ू': 'u', 'ृ': 'ri',
  'े': 'e', 'ै': 'ai', 'ो': 'o', 'ौ': 'au', 'ॉ': 'o', 'ॅ': 'e',
};

export const TRANSLIT_VIRAMA = '\u094D';
export const TRANSLIT_NUKTA_MARK = '\u093C';
export const TRANSLIT_ANUSVARA = '\u0902';
export const TRANSLIT_CHANDRABINDU = '\u0901';
export const TRANSLIT_VISARGA = '\u0903';
/** Consonants that turn an anusvara into "m" instead of "n" (labials). */
export const TRANSLIT_LABIALS: readonly string[] = ['प', 'फ', 'ब', 'भ', 'म'];
/** Devanagari danda marks become a space. */
export const TRANSLIT_PUNCTUATION: readonly string[] = ['।', '॥'];

/**
 * Whole-word exceptions where the rules give an unusual spelling. Keys are NFC Devanagari,
 * values are lowercase Roman. Add common names and menu words here.
 */
export const TRANSLIT_EXCEPTIONS: Record<string, string> = {
  'चाय': 'chai',
  'पनीर': 'paneer',
  'जी': 'ji',
  'कॉफी': 'coffee',
  'कॉफ़ी': 'coffee',
  'कोल्ड': 'cold',
  'सैंडविच': 'sandwich',
  'दूध': 'doodh',
  'समोसा': 'samosa',
  'लस्सी': 'lassi',
  'बिस्कुट': 'biscuit',
  'मेनू': 'menu',
  'सीमा': 'seema',
  'नीरज': 'neeraj',
  'मीना': 'meena',
  'राहुल': 'rahul',
  'पूजा': 'pooja',
  'सुमित': 'sumit',
  'विकास': 'vikas',
  'सुरेश': 'suresh',
  'रमेश': 'ramesh',
  'दिनेश': 'dinesh',
};

/** Words that stay lowercase when they follow a name ("Sharma ji"). */
export const TRANSLIT_LOWERCASE_AFTER_NAME: readonly string[] = ['ji'];
