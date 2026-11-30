// DES-005: Levenshtein and exact-match-first resolver (REQ-011, REQ-018).
// Pure and self-contained: no DOM, storage, clock or other module imports.

export interface MatchResult<T> {
  kind: 'exact' | 'fuzzy' | 'ambiguous' | 'none';
  match?: T;
  candidates?: T[];
}

export interface FuzzyCandidate<T> {
  item: T;
  names: string[];
}

/** Local comparison key: NFC, lowercase, trimmed, whitespace collapsed. */
function key(text: string): string {
  return (text ?? '').normalize('NFC').toLowerCase().replace(/\s+/g, ' ').trim();
}

/** Length in code points, so Devanagari and astral characters count once each. */
function cpLength(text: string): number {
  return Array.from(text).length;
}

/** Levenshtein distance over code points, two-row dynamic programming. */
export function levenshtein(a: string, b: string): number {
  const s = Array.from(a);
  const t = Array.from(b);
  if (s.length === 0) return t.length;
  if (t.length === 0) return s.length;
  let prev = new Array<number>(t.length + 1);
  let curr = new Array<number>(t.length + 1);
  for (let j = 0; j <= t.length; j++) prev[j] = j;
  for (let i = 1; i <= s.length; i++) {
    curr[0] = i;
    for (let j = 1; j <= t.length; j++) {
      const cost = s[i - 1] === t[j - 1] ? 0 : 1;
      curr[j] = Math.min(prev[j] + 1, curr[j - 1] + 1, prev[j - 1] + cost);
    }
    [prev, curr] = [curr, prev];
  }
  return prev[t.length];
}

/** Maximum accepted distance: 1 for names of 5 or fewer characters, else 2. */
export function threshold(name: string): number {
  return cpLength(name) <= 5 ? 1 : 2;
}

export function resolve<T>(spoken: string, candidates: FuzzyCandidate<T>[]): MatchResult<T> {
  const spokenKey = key(spoken);
  if (spokenKey === '') return { kind: 'none' };

  const normalized = candidates.map((c) => ({
    item: c.item,
    names: c.names.map(key).filter((n) => n !== ''),
  }));

  // Steps 2-3: exact match on name or synonym. No distance computation.
  const exactOwners = normalized.filter((c) => c.names.includes(spokenKey));
  if (exactOwners.length === 1) return { kind: 'exact', match: exactOwners[0].item };
  if (exactOwners.length > 1) {
    return { kind: 'ambiguous', candidates: exactOwners.map((c) => c.item) };
  }

  // Step 4: minimum distance per candidate, accepted within the compared name's threshold.
  const survivors: T[] = [];
  for (const c of normalized) {
    let accepted = false;
    for (const name of c.names) {
      if (levenshtein(spokenKey, name) <= threshold(name)) {
        accepted = true;
        break;
      }
    }
    if (accepted) survivors.push(c.item);
  }

  // Step 5.
  if (survivors.length === 1) return { kind: 'fuzzy', match: survivors[0] };
  if (survivors.length > 1) return { kind: 'ambiguous', candidates: survivors };
  return { kind: 'none' };
}
