// DES-006 Parser (REQ-006, REQ-007, REQ-008, REQ-010, REQ-011, REQ-012).
// Pure: no DOM, storage, clock or speech access. Never throws. All words come from the lexicon.
import { lexicon } from '../lang';
import type { MergedLexicon } from '../lang';
import type { Customer, Entry, MenuItem } from '../ledger/types';
import { normalize } from './normalize';
import { parseNumber } from './numbers';
import { resolve } from './fuzzy';
import { hasDevanagari, transliterateToRoman } from './translit';
import type { FuzzyCandidate } from './fuzzy';
import type { CustomerRef, Intent, ParsedLine, ParserContext } from './types';

/** Confirmation words are only honoured in short utterances so an order sentence is never read as "yes". */
const MAX_CONFIRM_TOKENS = 4;
const MAX_CUSTOMER_TOKENS = 3;

function tokenize(text: string, lang: MergedLexicon): string[] {
  return normalize(text, lang).replace(/,/g, ' , ').split(' ').filter((t) => t !== '');
}

function phrasesToTokens(phrases: string[], lang: MergedLexicon): string[][] {
  return phrases
    .map((p) => tokenize(p, lang))
    .filter((p) => p.length > 0)
    .sort((a, b) => b.length - a.length);
}

function matchesAt(tokens: string[], i: number, phrase: string[]): boolean {
  if (i + phrase.length > tokens.length) return false;
  for (let k = 0; k < phrase.length; k++) if (tokens[i + k] !== phrase[k]) return false;
  return true;
}

function containsPhrase(tokens: string[], phrases: string[][]): boolean {
  for (let i = 0; i < tokens.length; i++) {
    for (const p of phrases) if (matchesAt(tokens, i, p)) return true;
  }
  return false;
}

function removePhrases(tokens: string[], phrases: string[][]): { tokens: string[]; found: boolean } {
  const out: string[] = [];
  let found = false;
  let i = 0;
  while (i < tokens.length) {
    const hit = phrases.find((p) => matchesAt(tokens, i, p));
    if (hit) {
      found = true;
      i += hit.length;
    } else {
      out.push(tokens[i]);
      i += 1;
    }
  }
  return { tokens: out, found };
}

function classifyConfirmation(tokens: string[], lang: MergedLexicon): Intent['kind'] | null {
  if (tokens.length === 0 || tokens.length > MAX_CONFIRM_TOKENS) return null;
  // Negative words win over "sahi" in phrases like "sahi nahi hai".
  if (containsPhrase(tokens, phrasesToTokens(lang.commands.no, lang))) return 'confirm_no';
  if (containsPhrase(tokens, phrasesToTokens(lang.commands.cancel, lang))) return 'confirm_no';
  if (containsPhrase(tokens, phrasesToTokens(lang.commands.yes, lang))) return 'confirm_yes';
  return null;
}

function names(entity: { name: string; synonyms: string[] }, lang: MergedLexicon): string[] {
  return [entity.name, ...entity.synonyms].map((n) => normalize(n, lang)).filter((n) => n !== '');
}

interface SegmentResult {
  lines: ParsedLine[];
  unmatched: string[];
  quantityAssumed: boolean;
  sawQuantity: boolean;
}

/** Split tokens on connector tokens from the Language_File (for example "and" or ","). Empty segments are dropped. */
function splitSegments(tokens: string[], lang: MergedLexicon): string[][] {
  const connectors = new Set(lang.connectors);
  const segments: string[][] = [];
  let current: string[] = [];
  for (const t of tokens) {
    if (connectors.has(t)) {
      if (current.length > 0) segments.push(current);
      current = [];
    } else {
      current.push(t);
    }
  }
  if (current.length > 0) segments.push(current);
  return segments;
}

function parseSegments(
  tokens: string[],
  menu: MenuItem[],
  menuCandidates: FuzzyCandidate<MenuItem>[],
  lang: MergedLexicon,
): SegmentResult {
  const result: SegmentResult = { lines: [], unmatched: [], quantityAssumed: false, sawQuantity: false };
  const currency = new Set(lang.currencyUnits);
  for (const rawSeg of splitSegments(tokens, lang)) {
    const seg = rawSeg.filter((t) => !currency.has(t));
    if (seg.length === 0) continue;
    let quantity: number | null = null;
    let phrase = seg;
    const lead = parseNumber(seg, 0, lang);
    if (lead) {
      quantity = lead.value;
      phrase = seg.slice(lead.consumed);
    } else {
      // Trailing quantity, e.g. "shikanji 3" or "shikanji teen".
      for (const consumed of [2, 1]) {
        const start = seg.length - consumed;
        if (start < 1) continue;
        const tail = parseNumber(seg, start, lang);
        if (tail && tail.consumed === consumed) {
          quantity = tail.value;
          phrase = seg.slice(0, start);
          break;
        }
      }
    }
    const text = seg.join(' ');
    if (quantity !== null) result.sawQuantity = true;
    if (phrase.length === 0 || (quantity !== null && quantity < 1)) {
      result.unmatched.push(text);
      continue;
    }
    const match = resolve(phrase.join(' '), menuCandidates);
    if ((match.kind === 'exact' || match.kind === 'fuzzy') && match.match) {
      const item = menu.find((m) => m.id === match.match!.id) ?? match.match;
      if (quantity === null) result.quantityAssumed = true;
      result.lines.push({
        menuItemId: item.id,
        name: item.name,
        quantity: quantity ?? 1,
        unitPrice: item.price,
      });
    } else {
      result.unmatched.push(text);
    }
  }
  return result;
}

function fullyParsed(r: SegmentResult): boolean {
  return r.lines.length > 0 && r.unmatched.length === 0;
}

/** REQ-011: an unknown name is carried in Roman letters; the Devanagari form is kept as `original`. */
function unknownRef(spoken: string): CustomerRef {
  if (!hasDevanagari(spoken)) return { status: 'unknown', spoken };
  return { status: 'unknown', spoken: transliterateToRoman(spoken), original: spoken };
}

function toCustomerRef(spoken: string, candidates: FuzzyCandidate<Customer>[]): CustomerRef {
  const m = resolve(spoken, candidates);
  if ((m.kind === 'exact' || m.kind === 'fuzzy') && m.match) {
    return { status: 'resolved', customerId: m.match.id };
  }
  if (m.kind === 'ambiguous' && m.candidates) {
    return { status: 'ambiguous', candidates: m.candidates.map((c) => c.id) };
  }
  return unknownRef(spoken);
}

function isKnown(ref: CustomerRef): boolean {
  return ref.status === 'resolved' || ref.status === 'ambiguous';
}

interface Chunk {
  tokens: string[];
  followedByFiller: boolean;
}

/** Split tokens into chunks separated by runs of filler words ("ke naam pe", "ke khate mein", "ne"). */
function chunkByFillers(tokens: string[], fillers: Set<string>): Chunk[] {
  const chunks: Chunk[] = [];
  let current: string[] = [];
  let i = 0;
  while (i < tokens.length) {
    if (fillers.has(tokens[i])) {
      while (i < tokens.length && fillers.has(tokens[i])) i++;
      if (current.length > 0) chunks.push({ tokens: current, followedByFiller: true });
      current = [];
    } else {
      current.push(tokens[i]);
      i++;
    }
  }
  if (current.length > 0) chunks.push({ tokens: current, followedByFiller: false });
  return chunks;
}

function parseOrder(
  tokens: string[],
  text: string,
  ctx: ParserContext,
  lang: MergedLexicon,
): Intent {
  const unknown = (extra: Partial<Extract<Intent, { kind: 'unknown' }>> = {}): Intent => ({
    kind: 'unknown',
    text,
    ...extra,
  });
  const menu = Array.isArray(ctx.menu) ? ctx.menu : [];
  const customers = Array.isArray(ctx.customers) ? ctx.customers : [];
  const menuCandidates: FuzzyCandidate<MenuItem>[] = menu.map((m) => ({ item: m, names: names(m, lang) }));
  const customerCandidates: FuzzyCandidate<Customer>[] = customers.map((c) => ({
    item: c,
    names: names(c, lang),
  }));
  const items = (toks: string[]) => parseSegments(toks, menu, menuCandidates, lang);

  const stripped = removePhrases(tokens, phrasesToTokens(lang.commands.addOrder, lang));
  const fillers = new Set(lang.fillerWords);
  const chunks = chunkByFillers(stripped.tokens, fillers);

  let customer: CustomerRef | undefined;
  const itemTokenLists: string[][] = [];

  for (let ci = 0; ci < chunks.length; ci++) {
    const chunk = chunks[ci];
    const toks = chunk.tokens;
    if (!chunk.followedByFiller || customer !== undefined) {
      itemTokenLists.push(toks);
      continue;
    }
    // "2 sandwich for Priya": items first, then a filler, then the customer name.
    const next = chunks[ci + 1];
    const lead = next ? items(toks) : null;
    // A quantity with an unmatched item ("5 pizza for Aman") still takes the name after the filler,
    // so the failure is reported as unknown_item.
    if (next && lead && (fullyParsed(lead) || lead.sawQuantity)) {
      const nextRef = toCustomerRef(next.tokens.filter((t) => !lang.connectors.includes(t)).join(' '), customerCandidates);
      if (isKnown(nextRef)) {
        itemTokenLists.push(toks);
        customer = nextRef;
        ci++;
        continue;
      }
      // "5 shikanji for mannu": a trailing name that is no item, number or connector is a new customer.
      const nameTokens = next.tokens.filter((t) => !lang.connectors.includes(t));
      if (fullyParsed(lead) && nameTokens.length > 0 && nameTokens.length <= MAX_CUSTOMER_TOKENS && ci + 1 === chunks.length - 1) {
        const probe = items(nameTokens);
        if (probe.lines.length === 0 && !probe.sawQuantity && parseNumber(nameTokens, 0, lang) === null) {
          itemTokenLists.push(toks);
          customer = unknownRef(nameTokens.join(' '));
          ci++;
          continue;
        }
      }
    }
    const spokenWhole = toks.filter((t) => !lang.connectors.includes(t)).join(' ');
    const whole = toCustomerRef(spokenWhole, customerCandidates);
    if (isKnown(whole)) {
      customer = whole;
      continue;
    }
    // "3 shikanji Rohan ke khate mein": items first, customer is the tail of the chunk.
    let split = -1;
    let fallbackSplit = -1;
    for (let s = 1; s < toks.length; s++) {
      if (!fullyParsed(items(toks.slice(0, s)))) continue;
      fallbackSplit = s;
      const tail = toCustomerRef(toks.slice(s).join(' '), customerCandidates);
      if (isKnown(tail)) {
        split = s;
        break;
      }
    }
    const chosen = split >= 0 ? split : fallbackSplit;
    if (chosen >= 0) {
      itemTokenLists.push(toks.slice(0, chosen));
      customer = toCustomerRef(toks.slice(chosen).join(' '), customerCandidates);
    } else {
      customer = whole;
    }
  }

  // "Rohan 3 shikanji": a leading customer name without filler words.
  if (customer === undefined && itemTokenLists.length > 0) {
    const first = itemTokenLists[0];
    if (!fullyParsed(items(first))) {
      for (let k = 1; k <= Math.min(MAX_CUSTOMER_TOKENS, first.length - 1); k++) {
        const ref = toCustomerRef(first.slice(0, k).join(' '), customerCandidates);
        if (isKnown(ref) && fullyParsed(items(first.slice(k)))) {
          customer = ref;
          itemTokenLists[0] = first.slice(k);
          break;
        }
      }
    }
  }

  const lines: ParsedLine[] = [];
  const unmatched: string[] = [];
  let quantityAssumed = false;
  let sawQuantity = false;
  for (const list of itemTokenLists) {
    const r = items(list);
    lines.push(...r.lines);
    unmatched.push(...r.unmatched);
    quantityAssumed = quantityAssumed || r.quantityAssumed;
    sawQuantity = sawQuantity || r.sawQuantity;
  }

  if (unmatched.length > 0) {
    const looksLikeOrder = lines.length > 0 || stripped.found || sawQuantity;
    return looksLikeOrder
      ? unknown({ reason: 'unknown_item', unmatched: unmatched.join(', ') })
      : unknown();
  }
  if (lines.length === 0) return unknown();
  const resolvedCustomer: CustomerRef = customer ?? { status: 'missing' };
  const intent: Intent = { kind: 'add_order', customer: resolvedCustomer, lines, quantityAssumed };
  if (resolvedCustomer.status === 'resolved') {
    const dup = findDuplicate({ customerId: resolvedCustomer.customerId, lines }, ctx.entries, ctx.now);
    if (dup) intent.duplicate = dup;
  }
  return intent;
}

/** REQ-016: an identical active order for the same customer within this window counts as a duplicate. */
export const DUPLICATE_WINDOW_MS = 30 * 60 * 1000;

function lineKey(l: { menuItemId: string; quantity: number }): string {
  return `${l.menuItemId}\u0000${l.quantity}`;
}

/**
 * REQ-016: finds an active Entry for the same customer with the same multiset of (item, quantity),
 * written 0..30 minutes (inclusive) before `now`. Returns the closest match's whole minutes, else null.
 */
export function findDuplicate(
  order: { customerId: string; lines: { menuItemId: string; quantity: number }[] },
  entries: Entry[],
  now: number,
): { minutes: number } | null {
  if (!Array.isArray(entries) || !Array.isArray(order.lines) || order.lines.length === 0) return null;
  const want = order.lines.map(lineKey).sort().join('|');
  let best: number | null = null;
  for (const e of entries) {
    if (e.status !== 'active' || e.customerId !== order.customerId) continue;
    const elapsed = now - e.timestamp;
    if (!(elapsed >= 0 && elapsed <= DUPLICATE_WINDOW_MS)) continue;
    if (e.items.map(lineKey).sort().join('|') !== want) continue;
    if (best === null || elapsed < best) best = elapsed;
  }
  return best === null ? null : { minutes: Math.floor(best / 60000) };
}

/** Uppercase a leading Latin letter so "amit" is stored as "Amit". Devanagari is left unchanged. */
function titleCase(word: string): string {
  return /^[a-z]/.test(word) ? word[0].toUpperCase() + word.slice(1) : word;
}

/** REQ-017: "Naya customer, Amit" (Devanagari too). The name is the text left after the command words. */
function parseNewCustomer(tokens: string[], lang: MergedLexicon): Intent | null {
  const stripped = removePhrases(tokens, phrasesToTokens(lang.commands.newCustomer, lang));
  if (!stripped.found) return null;
  const skip = new Set(lang.connectors);
  const nameTokens = stripped.tokens.filter((t) => !skip.has(t));
  if (nameTokens.length === 0) return { kind: 'unknown', text: tokens.join(' '), reason: 'missing_customer' };
  const spoken = nameTokens.join(' ');
  if (hasDevanagari(spoken)) {
    return { kind: 'new_customer', name: transliterateToRoman(spoken), synonyms: [spoken] };
  }
  return { kind: 'new_customer', name: nameTokens.map(titleCase).join(' ') };
}

/** REQ-017: "Menu mein chai add karo, 15 rupaye". Needs a menu phrase, a name and a price from parseNumber. */
function parseAddMenuItem(tokens: string[], lang: MergedLexicon): Intent | null {
  const menuStrip = removePhrases(tokens, phrasesToTokens(lang.commands.addMenu, lang));
  if (!menuStrip.found) return null;
  const orderStrip = removePhrases(menuStrip.tokens, phrasesToTokens(lang.commands.addOrder, lang));
  const toks = orderStrip.tokens;
  const skip = new Set([...lang.connectors, ...lang.currencyUnits, ...lang.fillerWords]);
  let price: number | null = null;
  const nameTokens: string[] = [];
  for (let i = 0; i < toks.length; ) {
    const num: ReturnType<typeof parseNumber> = price === null ? parseNumber(toks, i, lang) : null;
    if (num) {
      price = num.value;
      i += num.consumed;
    } else {
      if (!skip.has(toks[i])) nameTokens.push(toks[i]);
      i += 1;
    }
  }
  const text = tokens.join(' ');
  if (nameTokens.length === 0) return { kind: 'unknown', text };
  if (price === null || !Number.isFinite(price) || price < 1) return { kind: 'unknown', text, reason: 'missing_amount' };
  const spoken = nameTokens.join(' ');
  if (hasDevanagari(spoken)) {
    return { kind: 'add_menu_item', name: transliterateToRoman(spoken).toLowerCase(), price, synonyms: [spoken] };
  }
  return { kind: 'add_menu_item', name: spoken, price };
}

/** REQ-013: "Rohan kitna baaki", "balance for Rohan", or the Devanagari equivalent. Null when no balance phrase is present. */
function parseBalanceQuery(tokens: string[], ctx: ParserContext, lang: MergedLexicon): Intent | null {
  const stripped = removePhrases(tokens, phrasesToTokens(lang.commands.balanceQuery, lang));
  if (!stripped.found) return null;
  const customers = Array.isArray(ctx.customers) ? ctx.customers : [];
  const candidates: FuzzyCandidate<Customer>[] = customers.map((c) => ({ item: c, names: names(c, lang) }));
  const skip = new Set([...lang.fillerWords, ...lang.connectors]);
  const rest = stripped.tokens.filter((t) => !skip.has(t));
  if (rest.length === 0) return { kind: 'balance_query', customer: { status: 'missing' } };
  const whole = toCustomerRef(rest.join(' '), candidates);
  if (isKnown(whole)) return { kind: 'balance_query', customer: whole };
  // Leftover words such as "hai" around the name: try short windows.
  for (let len = Math.min(MAX_CUSTOMER_TOKENS, rest.length - 1); len >= 1; len--) {
    for (let start = 0; start + len <= rest.length; start++) {
      const ref = toCustomerRef(rest.slice(start, start + len).join(' '), candidates);
      if (isKnown(ref)) return { kind: 'balance_query', customer: ref };
    }
  }
  return { kind: 'balance_query', customer: whole };
}
/**
 * REQ-014: "Rohan ne do sau rupaye diye", "Rohan ne 200 rupaye diye", "₹200 Rohan diye".
 * Needs a payment verb from the lexicon. Amount comes from digits or number words; null when absent or zero.
 */
function parsePayment(tokens: string[], ctx: ParserContext, lang: MergedLexicon): Intent | null {
  const stripped = removePhrases(tokens, phrasesToTokens(lang.commands.paymentVerb, lang));
  if (!stripped.found) return null;
  let amount: number | null = null;
  const rest: string[] = [];
  const toks = stripped.tokens;
  for (let i = 0; i < toks.length; ) {
    const num: ReturnType<typeof parseNumber> = amount === null ? parseNumber(toks, i, lang) : null;
    if (num) {
      amount = num.value;
      i += num.consumed;
    } else {
      rest.push(toks[i]);
      i += 1;
    }
  }
  if (amount !== null && amount < 1) amount = null;
  const customers = Array.isArray(ctx.customers) ? ctx.customers : [];
  const candidates: FuzzyCandidate<Customer>[] = customers.map((c) => ({ item: c, names: names(c, lang) }));
  const skip = new Set([...lang.fillerWords, ...lang.connectors, ...lang.currencyUnits]);
  const words = rest.filter((t) => !skip.has(t));
  if (words.length === 0) return { kind: 'payment', customer: { status: 'missing' }, amount };
  const whole = toCustomerRef(words.join(' '), candidates);
  if (isKnown(whole)) return { kind: 'payment', customer: whole, amount };
  for (let len = Math.min(MAX_CUSTOMER_TOKENS, words.length - 1); len >= 1; len--) {
    for (let start = 0; start + len <= words.length; start++) {
      const ref = toCustomerRef(words.slice(start, start + len).join(' '), candidates);
      if (isKnown(ref)) return { kind: 'payment', customer: ref, amount };
    }
  }
  return { kind: 'payment', customer: whole, amount };
}
/**
 * REQ-018: map a spoken or typed candidate name to one of the given customers.
 * Returns the customer id only when the text resolves to exactly one candidate, else null.
 */
export function resolveCandidateName(text: string, candidates: Customer[]): string | null {
  try {
    const lang = lexicon;
    const tokens = tokenize(typeof text === 'string' ? text : '', lang).filter((t) => !lang.connectors.includes(t));
    if (tokens.length === 0) return null;
    const pool: FuzzyCandidate<Customer>[] = candidates.map((c) => ({ item: c, names: names(c, lang) }));
    const whole = toCustomerRef(tokens.join(' '), pool);
    if (whole.status === 'resolved') return whole.customerId;
    const found = new Set<string>();
    for (const t of tokens) {
      const ref = toCustomerRef(t, pool);
      if (ref.status === 'resolved') found.add(ref.customerId);
    }
    return found.size === 1 ? [...found][0] : null;
  } catch {
    return null;
  }
}

/** Parse one utterance into an Intent. Pure and total: never throws. */
export function parse(text: string, ctx: ParserContext): Intent {
  const original = typeof text === 'string' ? text : '';
  try {
    const lang = lexicon;
    const tokens = tokenize(original, lang);
    if (tokens.length === 0) return { kind: 'unknown', text: original };

    // Priority 1: yes / no / cancel while a question is pending (REQ-010.1, 010.2).
    if (ctx.dialogueState === 'confirming' || ctx.dialogueState === 'disambiguating') {
      const kind = classifyConfirmation(tokens, lang);
      if (kind === 'confirm_yes') return { kind: 'confirm_yes' };
      if (kind === 'confirm_no') return { kind: 'confirm_no' };
    }

    // REQ-015: undo command words come from the Language_File.
    if (containsPhrase(tokens, phrasesToTokens(lang.commands.delete, lang))) return { kind: 'undo_last' };

    // REQ-017: setup commands.
    const newCustomerIntent = parseNewCustomer(tokens, lang);
    if (newCustomerIntent) return newCustomerIntent;
    const addMenuIntent = parseAddMenuItem(tokens, lang);
    if (addMenuIntent) return addMenuIntent;

    // Priority 2: balance_query (REQ-013). Priority 3: add_order. Priority 4: unknown.
    const balanceIntent = parseBalanceQuery(tokens, ctx, lang);
    if (balanceIntent) return balanceIntent;
    const paymentIntent = parsePayment(tokens, ctx, lang);
    if (paymentIntent) return paymentIntent;
    return parseOrder(tokens, original, ctx, lang);
  } catch {
    return { kind: 'unknown', text: original };
  }
}
