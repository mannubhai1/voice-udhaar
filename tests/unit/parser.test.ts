import { describe, it, expect } from 'vitest';
import { parse } from '../../src/parser/parse';
import type { ParserContext, Intent } from '../../src/parser/types';
import { preloadLedger } from '../../src/ledger/preload';
import { orderAmount } from '../../src/ledger/balance';

const L = preloadLedger();
const ctx = (over: Partial<ParserContext> = {}): ParserContext => ({
  menu: L.menu,
  customers: L.customers,
  entries: [],
  payments: [],
  now: 1_700_000_000_000,
  dialogueState: 'idle',
  ...over,
});

function order(text: string, c = ctx()) {
  const i = parse(text, c);
  if (i.kind !== 'add_order') throw new Error(`expected add_order, got ${JSON.stringify(i)}`);
  return i;
}
const summary = (lines: { menuItemId: string; quantity: number }[]) =>
  lines.map((l) => [l.menuItemId, l.quantity]);

describe('REQ-006', () => {
  it('[REQ-006] is deterministic for the same input', () => {
    const t = 'Rohan ke naam pe 3 shikanji add karo';
    expect(parse(t, ctx())).toEqual(parse(t, ctx()));
  });

  it('[REQ-006] text without known words yields unknown', () => {
    const i = parse('mausam kaisa hai', ctx());
    expect(i.kind).toBe('unknown');
  });

  it('[REQ-006] empty, whitespace and non-string input never throw', () => {
    expect(parse('', ctx()).kind).toBe('unknown');
    expect(parse('   ', ctx()).kind).toBe('unknown');
    expect(() => parse(undefined as unknown as string, ctx())).not.toThrow();
    expect(parse(null as unknown as string, ctx()).kind).toBe('unknown');
  });

  it('[REQ-006] malformed context never throws', () => {
    expect(() => parse('teen shikanji', { ...ctx(), menu: undefined as never })).not.toThrow();
  });

  it('[REQ-006] does not mutate its context', () => {
    const c = ctx();
    const before = JSON.stringify(c);
    parse('Rohan ke naam pe 3 shikanji add karo', c);
    expect(JSON.stringify(c)).toBe(before);
  });
});

describe('REQ-008', () => {
  it('[REQ-008] Devanagari order: तीन शिकंजी, एक सैंडविच', () => {
    const i = order('तीन शिकंजी, एक सैंडविच');
    expect(summary(i.lines)).toEqual([['item-shikanji', 3], ['item-sandwich', 1]]);
  });

  it('[REQ-008] Roman Hinglish order: teen shikanji, ek sandvich', () => {
    const i = order('teen shikanji, ek sandvich');
    expect(summary(i.lines)).toEqual([['item-shikanji', 3], ['item-sandwich', 1]]);
  });

  it('[REQ-008] mixed script: Rohan ke naam pe 3 shikanji add karo', () => {
    const i = order('Rohan ke naam pe 3 shikanji add karo');
    expect(i.customer).toEqual({ status: 'resolved', customerId: 'cust-rohan' });
    expect(summary(i.lines)).toEqual([['item-shikanji', 3]]);
    expect(i.quantityAssumed).toBe(false);
  });

  it('[REQ-008] same order in three scripts gives the same lines', () => {
    const a = order('तीन शिकंजी, एक सैंडविच').lines;
    const b = order('teen shikanji, ek sandvich').lines;
    const c = order('3 शिकंजी aur १ sandwich').lines;
    expect(b).toEqual(a);
    expect(c).toEqual(a);
  });

  it('[REQ-008] multiple items are all extracted, including with "aur" and "और"', () => {
    expect(order('2 shikanji aur 1 sandwich aur 1 water').lines).toHaveLength(3);
    expect(order('2 शिकंजी और 1 सैंडविच').lines).toHaveLength(2);
  });

  it('[REQ-008] case and punctuation do not change the result', () => {
    expect(parse('TEEN SHIKANJI!!!', ctx())).toEqual(parse('teen shikanji', ctx()));
  });
});

describe('REQ-011', () => {
  it('[REQ-011] Devanagari customer name resolves', () => {
    const i = order('रोहन के नाम पे 2 शिकंजी जोड़ो');
    expect(i.customer).toEqual({ status: 'resolved', customerId: 'cust-rohan' });
  });

  it('[REQ-011] exact "Rohan" is selected over Rohit', () => {
    const i = order('Rohan ke naam pe 1 water');
    expect(i.customer).toEqual({ status: 'resolved', customerId: 'cust-rohan' });
  });

  it('[REQ-011] "Rohin" is ambiguous between Rohan and Rohit', () => {
    const i = order('Rohin ke naam pe 1 water');
    expect(i.customer.status).toBe('ambiguous');
    if (i.customer.status === 'ambiguous') {
      expect([...i.customer.candidates].sort()).toEqual(['cust-rohan', 'cust-rohit']);
    }
  });

  it('[REQ-011] fuzzy item spelling resolves (sandwch)', () => {
    expect(order('Aman ke naam pe 1 sandwch').lines[0].menuItemId).toBe('item-sandwich');
  });

  it('[REQ-011] unknown customer is reported with spoken text', () => {
    const i = order('Zorro ke naam pe 1 water');
    expect(i.customer).toEqual({ status: 'unknown', spoken: 'zorro' });
  });

  it('[REQ-011] missing customer is flagged', () => {
    expect(order('teen shikanji').customer).toEqual({ status: 'missing' });
  });
});

describe('REQ-007', () => {
  it('[REQ-007] missing quantity defaults to 1 and sets quantityAssumed', () => {
    const i = order('Priya ke naam pe shikanji add karo');
    expect(i.lines[0].quantity).toBe(1);
    expect(i.quantityAssumed).toBe(true);
  });

  it('[REQ-007] explicit quantity does not set quantityAssumed', () => {
    expect(order('Priya ke naam pe do shikanji add karo').quantityAssumed).toBe(false);
  });

  it('[REQ-007] Marathi quantity "don shikanji" is 2', () => {
    expect(order('don shikanji').lines[0].quantity).toBe(2);
  });

  it('[REQ-007] trailing quantity "shikanji 3" is read', () => {
    expect(order('shikanji 3').lines[0].quantity).toBe(3);
  });

  it('[REQ-007] 140 rupee order: 3 shikanji + 1 sandwich', () => {
    const i = order('Rohan ke naam pe 3 shikanji aur 1 sandwich');
    expect(orderAmount(i.lines)).toBe(140);
    expect(i.lines.map((l) => l.unitPrice)).toEqual([30, 50]);
  });

  it('[REQ-007] unit prices come from the supplied menu', () => {
    const menu = L.menu.map((m) => (m.id === 'item-shikanji' ? { ...m, price: 99 } : m));
    expect(order('2 shikanji', ctx({ menu })).lines[0].unitPrice).toBe(99);
  });

  it('[REQ-007] unknown item gives unknown with reason unknown_item', () => {
    const i = parse('Rohan ke naam pe 2 pizza add karo', ctx());
    expect(i.kind).toBe('unknown');
    if (i.kind === 'unknown') {
      expect(i.reason).toBe('unknown_item');
      expect(i.unmatched).toContain('pizza');
    }
  });
});

describe('REQ-010', () => {
  const yesNo = (t: string, state: ParserContext['dialogueState']): Intent['kind'] =>
    parse(t, ctx({ dialogueState: state })).kind;

  it('[REQ-010] yes words while confirming', () => {
    for (const t of ['haan', 'हाँ', 'Haan!', 'sahi', 'theek hai']) expect(yesNo(t, 'confirming')).toBe('confirm_yes');
  });

  it('[REQ-010] no and cancel words while confirming', () => {
    for (const t of ['nahi', 'नहीं', 'galat', 'radd karo']) expect(yesNo(t, 'confirming')).toBe('confirm_no');
  });

  it('[REQ-010] "sahi nahi hai" is no, not yes', () => {
    expect(yesNo('sahi nahi hai', 'confirming')).toBe('confirm_no');
  });

  it('[REQ-010] yes/no also work while disambiguating', () => {
    expect(yesNo('haan', 'disambiguating')).toBe('confirm_yes');
  });

  it('[REQ-010] yes word is not a confirmation while idle', () => {
    expect(yesNo('haan', 'idle')).toBe('unknown');
  });

  it('[REQ-010] a long order sentence is not read as yes', () => {
    expect(yesNo('Rohan ke naam pe 3 shikanji haan', 'confirming')).not.toBe('confirm_yes');
  });
});

describe('REQ-006 / REQ-007 English phrasing', () => {
  it('[REQ-006] "Add 2 sandwich for Priya" is an order for Priya', () => {
    const i = order('Add 2 sandwich for Priya');
    expect(i.customer).toEqual({ status: 'resolved', customerId: 'cust-priya' });
    expect(summary(i.lines)).toEqual([['item-sandwich', 2]]);
  });
  it('[REQ-006] "add 3 shikanji for Aman" is an order for Aman', () => {
    const i = order('add 3 shikanji for Aman');
    expect(i.customer).toEqual({ status: 'resolved', customerId: 'cust-aman' });
    expect(summary(i.lines)).toEqual([['item-shikanji', 3]]);
  });
  it('[REQ-013] "How much does Aman owe" is a balance query', () => {
    expect(parse('How much does Aman owe', ctx())).toEqual({
      kind: 'balance_query',
      customer: { status: 'resolved', customerId: 'cust-aman' },
    });
  });
  it('[REQ-014] "Priya paid 200 rupees" is a payment', () => {
    expect(parse('Priya paid 200 rupees', ctx())).toMatchObject({ kind: 'payment', amount: 200 });
  });
  it('[REQ-015] "undo" is undo_last', () => {
    expect(parse('undo', ctx())).toEqual({ kind: 'undo_last' });
  });
  it('[REQ-017] "New customer Amit" and "Add chai to menu 15 rupees" are setup intents', () => {
    expect(parse('New customer Amit', ctx())).toEqual({ kind: 'new_customer', name: 'Amit' });
    expect(parse('Add chai to menu 15 rupees', ctx())).toEqual({ kind: 'add_menu_item', name: 'chai', price: 15 });
  });
  it('[REQ-007] "do paani" still means two water (Hinglish "do" is not an English filler)', () => {
    const i = order('Sharma ji ko do paani');
    expect(summary(i.lines)).toEqual([['item-water', 2]]);
  });
});
