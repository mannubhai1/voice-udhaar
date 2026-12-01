import { describe, expect, it } from 'vitest';
import { preloadLedger } from '../../src/ledger/preload';
import { addCustomer, addMenuItem, customerExists, DuplicateNameError, menuItemExists } from '../../src/ledger/operations';
import { parse } from '../../src/parser/parse';
import { transliterateToRoman } from '../../src/parser/translit';
import type { Intent, ParserContext } from '../../src/parser/types';

const L = preloadLedger();
const ctx = (over: Partial<ParserContext> = {}): ParserContext => ({
  menu: L.menu,
  customers: L.customers,
  entries: [],
  payments: [],
  now: 1_000_000,
  dialogueState: 'idle',
  ...over,
});
const p = (t: string): Intent => parse(t, ctx());

describe('REQ-011', () => {
  it.each([
    ['अमित', 'Amit'],
    ['मन्नू', 'Mannu'],
    ['रोहन', 'Rohan'],
    ['रोहित', 'Rohit'],
    ['प्रिया', 'Priya'],
    ['शर्मा', 'Sharma'],
    ['शर्मा जी', 'Sharma ji'],
    ['अमन', 'Aman'],
    ['चाय', 'Chai'],
    ['पनीर', 'Paneer'],
    ['शिकंजी', 'Shikanji'],
    ['सुनीता', 'Sunita'],
    ['कपिल', 'Kapil'],
    ['दीपक', 'Dipak'],
    ['कमला', 'Kamla'],
    ['नमस्ते', 'Namaste'],
    ['सरकार', 'Sarkar'],
    ['राधा', 'Radha'],
    ['गणेश', 'Ganesh'],
    ['विजय', 'Vijay'],
    ['संपत', 'Sampat'],
    ['महेश', 'Mahesh'],
    ['ज़रा', 'Zara'],
    ['मेनू', 'Menu'],
  ])('[REQ-011] transliterates %s to %s', (input, expected) => {
    expect(transliterateToRoman(input)).toBe(expected);
  });

  it('[REQ-011] Latin text passes through untouched', () => {
    for (const t of ['Amit', 'sharma ji', 'cold coffee', '5 shikanji for Aman', '']) {
      expect(transliterateToRoman(t)).toBe(t);
    }
  });

  it('[REQ-011] mixed text transliterates only the Devanagari words', () => {
    expect(transliterateToRoman('2 shikanji for मन्नू')).toBe('2 shikanji for Mannu');
  });

  describe('parser outputs', () => {
    it('[REQ-011][REQ-017] new customer in Devanagari carries the Roman name and the original as a synonym', () => {
      expect(p('नया ग्राहक अमित')).toEqual({ kind: 'new_customer', name: 'Amit', synonyms: ['अमित'] });
      expect(p('नया ग्राहक शर्मा जी')).toMatchObject({ kind: 'new_customer', name: 'Sharma ji' });
    });
    it.each(['मन्नू के लिए 5 शिकंजी', 'मन्नू को 5 शिकंजी', 'मन्नू के नाम पे 5 शिकंजी'])(
      '[REQ-011][REQ-018] unknown customer in an order: %s',
      (text) => {
        const i = p(text);
        expect(i).toMatchObject({ kind: 'add_order', customer: { status: 'unknown', spoken: 'Mannu', original: 'मन्नू' } });
        if (i.kind === 'add_order') expect(i.lines).toMatchObject([{ menuItemId: 'item-shikanji', quantity: 5 }]);
      },
    );
    it('[REQ-011][REQ-017] add menu item in Devanagari is a lowercase Roman name', () => {
      expect(p('मेनू में चाय जोड़ो, 15 रुपये')).toEqual({
        kind: 'add_menu_item',
        name: 'chai',
        price: 15,
        synonyms: ['चाय'],
      });
    });
    it('[REQ-011] Roman input is unchanged and has no synonyms', () => {
      expect(p('naya customer amit')).toEqual({ kind: 'new_customer', name: 'Amit' });
    });
  });

  describe('ledger operations', () => {
    it('[REQ-011][REQ-017] addCustomer stores the Roman name and the Devanagari synonym', () => {
      const next = addCustomer(L, 'अमित', 1);
      expect(next.customers.at(-1)).toMatchObject({ name: 'Amit', synonyms: ['अमित'] });
      const viaIntent = addCustomer(L, 'Amit', 1, ['अमित']);
      expect(viaIntent.customers.at(-1)).toMatchObject({ name: 'Amit', synonyms: ['अमित'] });
    });
    it('[REQ-011][REQ-017] addMenuItem stores a lowercase Roman name and the synonym', () => {
      const next = addMenuItem(L, { name: 'चाय', price: 15 }, 1);
      expect(next.menu.at(-1)).toMatchObject({ name: 'chai', price: 15, synonyms: ['चाय'] });
    });
    it('[REQ-011][REQ-017] Devanagari and Roman spellings count as the same name', () => {
      const withAmit = addCustomer(L, 'Amit', 1);
      expect(customerExists(withAmit.customers, 'अमित')).toBe(true);
      expect(() => addCustomer(withAmit, 'अमित', 2)).toThrow(DuplicateNameError);
      expect(customerExists(L.customers, 'रोहन')).toBe(true);
      const withChai = addMenuItem(L, { name: 'chai', price: 10 }, 1);
      expect(menuItemExists(withChai.menu, 'चाय')).toBe(true);
      expect(() => addMenuItem(withChai, { name: 'चाय', price: 12 }, 2)).toThrow(DuplicateNameError);
    });
    it('[REQ-011][REQ-018] a Devanagari name resolves through the synonym after creation', () => {
      const next = addCustomer(L, 'Amit', 1, ['अमित']);
      const i = parse('अमित के लिए 2 शिकंजी', ctx({ customers: next.customers }));
      expect(i).toMatchObject({ kind: 'add_order', customer: { status: 'resolved', customerId: next.customers.at(-1)?.id } });
    });
  });
});
