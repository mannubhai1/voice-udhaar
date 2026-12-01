import { describe, expect, it } from 'vitest';
import { transition } from '../../src/dialogue/transition';
import type { DialogueState, Effect, MachineContext, PendingAction } from '../../src/dialogue/types';
import { renderReply } from '../../src/lang/replies';
import { addCustomer, addMenuItem, DuplicateNameError } from '../../src/ledger/operations';
import { preloadLedger } from '../../src/ledger/preload';
import type { Ledger } from '../../src/ledger/types';
import { parse } from '../../src/parser/parse';
import type { Intent } from '../../src/parser/types';

const NOW = 10_000_000;
const idle: DialogueState = { name: 'idle' };

const mctx = (l: Ledger): MachineContext => ({
  customers: l.customers,
  menu: l.menu,
  entries: l.entries,
  payments: l.payments,
  now: NOW,
  speaking: false,
});

const say = (text: string, l: Ledger, dialogueState: 'idle' | 'confirming' = 'idle'): Intent =>
  parse(text, {
    menu: l.menu,
    customers: l.customers,
    entries: l.entries,
    payments: l.payments,
    now: NOW,
    dialogueState,
  });

const commits = (effects: Effect[]) => effects.filter((e) => e.type === 'commit');
const speaks = (effects: Effect[]) => effects.filter((e) => e.type === 'speak');

/** Mirrors the hook's commit step so tests exercise the real operations. */
function apply(l: Ledger, a: PendingAction): Ledger {
  if (a.kind === 'new_customer') return addCustomer(l, a.name, NOW, a.synonyms);
  if (a.kind === 'add_menu_item') return addMenuItem(l, { name: a.name, price: a.price, synonyms: a.synonyms }, NOW);
  throw new Error('unexpected action');
}

/** Utterance -> read-back (no write yet) -> YES -> commit effect -> ledger. */
function setupFlow(text: string, l: Ledger) {
  const intent = say(text, l);
  const first = transition(idle, { type: 'INTENT', intent }, mctx(l));
  const second = transition(first.state, { type: 'YES' }, mctx(l));
  return { intent, first, second };
}

describe('REQ-017', () => {
  describe('new customer in Devanagari, Roman and mixed forms', () => {
    const cases: [string, string, string, string[]][] = [
      ['Roman', 'Naya customer, Amit', 'Amit', []],
      ['Roman lowercase', 'naya customer amit', 'Amit', []],
      ['Devanagari command, Roman name', 'नया ग्राहक Amit', 'Amit', []],
      ['Devanagari', 'नया ग्राहक अमित', 'Amit', ['अमित']],
      ['mixed', 'नया customer, अमित', 'Amit', ['अमित']],
      ['mixed Roman command', 'Naya customer अमित', 'Amit', ['अमित']],
    ];
    for (const [label, text, name, syns] of cases) {
      const extra = syns.length > 0 ? { synonyms: syns } : {};
      it(`[REQ-011][REQ-017] ${label}: "${text}" reads back ${name} and saves only after YES`, () => {
        const l = preloadLedger();
        const before = JSON.parse(JSON.stringify(l));
        const { intent, first, second } = setupFlow(text, l);
        expect(intent).toEqual({ kind: 'new_customer', name, ...extra });
        // Read-back: no write, nothing saved yet.
        expect(first.state).toEqual({ name: 'confirming', pending: { kind: 'new_customer', name, ...extra } });
        expect(commits(first.effects)).toEqual([]);
        expect(first.effects).toEqual([{ type: 'speak', replyKey: 'newCustomerReadback', params: { name } }]);
        expect(l).toEqual(before);
        // YES: exactly one commit.
        expect(second.state).toEqual(idle);
        expect(commits(second.effects)).toEqual([{ type: 'commit', action: { kind: 'new_customer', name, ...extra } }]);
        const next = apply(l, { kind: 'new_customer', name, ...extra });
        expect(next.customers).toHaveLength(l.customers.length + 1);
        expect(next.customers.at(-1)?.name).toBe(name);
        expect(next.customers.at(-1)?.synonyms).toEqual(syns);
        expect(l).toEqual(before);
      });
    }

    it('[REQ-017] NO after the read-back saves nothing', () => {
      const l = preloadLedger();
      const first = transition(idle, { type: 'INTENT', intent: say('Naya customer, Amit', l) }, mctx(l));
      const no = transition(first.state, { type: 'NO' }, mctx(l));
      expect(no.state).toEqual(idle);
      expect(commits(no.effects)).toEqual([]);
    });
  });

  describe('add menu item in Devanagari, Roman and mixed forms', () => {
    const cases: [string, string, string, number, string[]][] = [
      ['Roman', 'Menu mein chai add karo, 15 rupaye', 'chai', 15, []],
      ['Devanagari', 'मेनू में चाय जोड़ो 15 रुपये', 'chai', 15, ['चाय']],
      ['mixed', 'Menu mein चाय add karo, 15 rupaye', 'chai', 15, ['चाय']],
      ['Devanagari digits', 'menu mein chai add karo, १५ rupaye', 'chai', 15, []],
    ];
    for (const [label, text, name, price, syns] of cases) {
      const extra = syns.length > 0 ? { synonyms: syns } : {};
      it(`[REQ-011][REQ-017] ${label}: "${text}" reads back ${name} at ${price} and saves only after YES`, () => {
        const l = preloadLedger();
        const before = JSON.parse(JSON.stringify(l));
        const { intent, first, second } = setupFlow(text, l);
        expect(intent).toEqual({ kind: 'add_menu_item', name, price, ...extra });
        expect(first.state).toEqual({ name: 'confirming', pending: { kind: 'add_menu_item', name, price, ...extra } });
        expect(commits(first.effects)).toEqual([]);
        expect(first.effects).toEqual([{ type: 'speak', replyKey: 'addMenuReadback', params: { name, price } }]);
        expect(l).toEqual(before);
        expect(commits(second.effects)).toEqual([{ type: 'commit', action: { kind: 'add_menu_item', name, price, ...extra } }]);
        const next = apply(l, { kind: 'add_menu_item', name, price, ...extra });
        expect(next.menu).toHaveLength(l.menu.length + 1);
        expect(next.menu.at(-1)).toMatchObject({ name, price, synonyms: syns });
        expect(l).toEqual(before);
      });
    }

    it('[REQ-017] NO after the read-back saves nothing', () => {
      const l = preloadLedger();
      const first = transition(idle, { type: 'INTENT', intent: say('Menu mein chai add karo, 15 rupaye', l) }, mctx(l));
      const no = transition(first.state, { type: 'NO' }, mctx(l));
      expect(commits(no.effects)).toEqual([]);
    });
  });

  describe('a saved customer is then usable', () => {
    it('[REQ-017] after YES the new customer resolves in later orders', () => {
      let l = preloadLedger();
      l = apply(l, { kind: 'new_customer', name: 'Amit' });
      const intent = say('Amit ko ek water', l);
      expect(intent.kind).toBe('add_order');
      if (intent.kind === 'add_order') expect(intent.customer.status).toBe('resolved');
    });
  });

  describe('duplicate names leave the ledger unchanged and speak alreadyExists', () => {
    const customerDupes: [string, string, string][] = [
      ['exact name', 'Naya customer, Aman', 'Aman'],
      ['upper case', 'Naya customer, AMAN', 'AMAN'],
      ['lower case', 'naya customer aman', 'Aman'],
      ['Devanagari synonym', 'नया ग्राहक अमन', 'अमन'],
      ['mixed command, synonym', 'नया customer, अमन', 'अमन'],
      ['two-word name', 'Naya customer, Sharma ji', 'Sharma Ji'],
    ];
    for (const [label, text] of customerDupes) {
      it(`[REQ-017] customer ${label}: "${text}"`, () => {
        const l = preloadLedger();
        const before = JSON.parse(JSON.stringify(l));
        const intent = say(text, l);
        expect(intent.kind).toBe('new_customer');
        const r = transition(idle, { type: 'INTENT', intent }, mctx(l));
        expect(r.state).toEqual(idle);
        expect(commits(r.effects)).toEqual([]);
        const sp = speaks(r.effects);
        expect(sp).toHaveLength(1);
        expect(sp[0]).toMatchObject({ replyKey: 'alreadyExists' });
        expect(() => renderReply('alreadyExists', { name: String((sp[0] as unknown as { params: { name: string } }).params.name) })).not.toThrow();
        if (intent.kind === 'new_customer') {
          expect(() => addCustomer(l, intent.name, NOW)).toThrow(DuplicateNameError);
        }
        expect(l).toEqual(before);
      });
    }

    const menuDupes: [string, string][] = [
      ['exact name', 'Menu mein water add karo, 25 rupaye'],
      ['upper case', 'Menu mein WATER add karo, 25 rupaye'],
      ['Devanagari synonym', 'मेनू में पानी जोड़ो 25 रुपये'],
      ['Roman synonym', 'Menu mein paani add karo, 25 rupaye'],
      ['mixed synonym', 'Menu mein पानी add karo, 25 rupaye'],
    ];
    for (const [label, text] of menuDupes) {
      it(`[REQ-017] menu item ${label}: "${text}"`, () => {
        const l = preloadLedger();
        const before = JSON.parse(JSON.stringify(l));
        const intent = say(text, l);
        expect(intent.kind).toBe('add_menu_item');
        const r = transition(idle, { type: 'INTENT', intent }, mctx(l));
        expect(r.state).toEqual(idle);
        expect(commits(r.effects)).toEqual([]);
        expect(speaks(r.effects)).toHaveLength(1);
        expect(speaks(r.effects)[0]).toMatchObject({ replyKey: 'alreadyExists' });
        if (intent.kind === 'add_menu_item') {
          expect(() => addMenuItem(l, { name: intent.name, price: intent.price }, NOW)).toThrow(DuplicateNameError);
        }
        expect(l).toEqual(before);
      });
    }

    it('[REQ-017] a name saved earlier in the session is a duplicate afterwards', () => {
      let l = preloadLedger();
      l = apply(l, { kind: 'new_customer', name: 'Amit' });
      const snapshot = JSON.parse(JSON.stringify(l));
      const r = transition(idle, { type: 'INTENT', intent: say('नया ग्राहक AMIT', l) }, mctx(l));
      expect(commits(r.effects)).toEqual([]);
      expect(speaks(r.effects)[0]).toMatchObject({ replyKey: 'alreadyExists' });
      expect(l).toEqual(snapshot);
    });
  });

  describe('REQ-025 English setup replies', () => {
    it('[REQ-025] read-backs and alreadyExists render in English display and spoken form', () => {
      for (const r of [
        renderReply('newCustomerReadback', { name: 'Amit' }),
        renderReply('addMenuReadback', { name: 'chai', price: 15 }),
        renderReply('alreadyExists', { name: 'Aman' }),
      ]) {
        expect(r.text).toMatch(/[A-Za-z]/);
        expect(r.text).not.toMatch(/[\u0900-\u097F]/);
        expect(r.spoken.length).toBeGreaterThan(0);
      }
      expect(renderReply('newCustomerReadback', { name: 'Amit' }).text).toContain('Amit');
      expect(renderReply('addMenuReadback', { name: 'chai', price: 15 }).text).toContain('15');
    });
  });
});
