// @vitest-environment jsdom
// Typed input visibility and save flow, plus the unknown trailing customer name.
// Traceability: {TICKET}-typed-order; tags REQ-004, REQ-011, REQ-012, REQ-018, REQ-025.
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import type { Recognizer } from '../../src/speech/recognizer';
import { preloadLedger } from '../../src/ledger/preload';
import type { Ledger } from '../../src/ledger/types';
import type { StorageLike } from '../../src/hooks/useVoiceUdhaar';
import { parse } from '../../src/parser/parse';
import App from '../../src/ui/App';

let saved: Ledger[] = [];
let spoken: string[] = [];

function setup() {
  saved = [];
  spoken = [];
  const storage: StorageLike = {
    load: () => ({ ledger: preloadLedger(), resetNotice: false }),
    save: (l) => {
      saved.push(l);
      return { ok: true };
    },
    reset: () => preloadLedger(),
  };
  const recognizer: Recognizer = { supported: true, start: () => undefined, stop: () => undefined, on: () => undefined };
  const speaker = {
    speak: (text: string, opts?: { onEnd?: () => void }) => {
      spoken.push(text);
      opts?.onEnd?.();
    },
  };
  return render(<App deps={{ recognizer, speaker, storage }} />);
}
const type = (text: string): void => {
  fireEvent.change(screen.getByRole('textbox'), { target: { value: text } });
  fireEvent.click(screen.getByRole('button', { name: /^Send$/ }));
};
const yes = (): void => {
  fireEvent.click(screen.getByRole('button', { name: /^Yes$/ }));
};
const records = (): HTMLElement => screen.getByRole('region', { name: "Today's records" });

afterEach(cleanup);

describe('[REQ-004][REQ-012] typed input layout and feedback', () => {
  it('places the typed input, transcript, reply and confirmation above Try saying and records', () => {
    const { container } = setup();
    type('Aman ke naam pe 3 shikanji add karo');
    const before = (a: Element | null, b: Element | null): boolean =>
      !!a && !!b && !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
    const input = container.querySelector('.typed-input');
    const card = container.querySelector('.confirmation-card');
    const reply = container.querySelector('.reply');
    const tryList = container.querySelector('.try-list');
    const list = container.querySelector('.entries');
    expect(before(container.querySelector('.app-header'), input)).toBe(true);
    expect(before(input, container.querySelector('.transcript'))).toBe(true);
    expect(before(input, card)).toBe(true);
    expect(before(input, reply)).toBe(true);
    expect(before(card, tryList)).toBe(true);
    expect(before(card, list)).toBe(true);
  });

  it('shows "Tap Yes to save" and "Waiting for your Yes" until confirmed', () => {
    setup();
    type('Aman ke naam pe 3 shikanji add karo');
    const card = screen.getByRole('region', { name: 'Confirmation' });
    expect(within(card).getByText('Tap Yes to save')).toBeTruthy();
    expect(screen.getByText('Waiting for your Yes')).toBeTruthy();
    yes();
    expect(screen.queryByText('Waiting for your Yes')).toBeNull();
  });

  it('[REQ-025] typed order -> Yes adds the entry to the list and to storage, and replies Saved.', () => {
    setup();
    type('Aman ke naam pe 3 shikanji add karo');
    expect(saved).toHaveLength(0);
    yes();
    expect(saved).toHaveLength(1);
    expect(saved[0]!.entries).toHaveLength(1);
    expect(saved[0]!.entries[0]).toMatchObject({ customerId: 'cust-aman', amount: 90, status: 'active' });
    expect(within(records()).getByText('Aman')).toBeTruthy();
    expect(within(records()).getByText('+₹90')).toBeTruthy();
    expect(screen.getAllByText('Saved.').length).toBeGreaterThan(0);
    expect(spoken.at(-1)).toBe('Saved.');
  });
});

describe('[REQ-011][REQ-018][REQ-025] unknown trailing customer name', () => {
  const ctx = () => {
    const l = preloadLedger();
    return { menu: l.menu, customers: l.customers, entries: [], payments: [], now: 0, dialogueState: 'idle' as const };
  };
  const unknownMannu = {
    kind: 'add_order',
    customer: { status: 'unknown', spoken: 'mannu' },
    lines: [{ menuItemId: 'item-shikanji', quantity: 5 }],
  };

  it.each(['5 shikanjis for mannu', 'mannu ko 5 shikanji', 'add 5 shikanji for mannu', '5 shikanjis for mannu please'])(
    '[REQ-011] "%s" -> add_order with unknown customer mannu',
    (text) => {
      expect(parse(text, ctx())).toMatchObject(unknownMannu);
    },
  );

  it('[REQ-011] "5 pizza for Aman" is still unknown_item and "5 shikanjis for Aman" still resolves', () => {
    expect(parse('5 pizza for Aman', ctx())).toMatchObject({ kind: 'unknown', reason: 'unknown_item' });
    expect(parse('5 shikanjis for Aman', ctx())).toMatchObject({
      kind: 'add_order',
      customer: { status: 'resolved', customerId: 'cust-aman' },
    });
  });

  it('[REQ-018] full flow: create Mannu, confirm the order, record appears and is stored', () => {
    setup();
    type('5 shikanjis for mannu');
    expect(screen.getByText('Waiting for your Yes')).toBeTruthy();
    expect(saved).toHaveLength(0);
    yes(); // create customer; order read-back follows
    expect(saved).toHaveLength(1);
    expect(saved[0]!.customers.at(-1)!.name).toBe('Mannu');
    const card = screen.getByRole('region', { name: 'Confirmation' });
    expect(within(card).getByText('Mannu')).toBeTruthy();
    yes(); // confirm the order
    expect(saved).toHaveLength(2);
    expect(saved[1]!.entries[0]).toMatchObject({ amount: 150, status: 'active' });
    expect(within(records()).getByText('Mannu')).toBeTruthy();
    expect(within(records()).getByText('+₹150')).toBeTruthy();
  });
});
