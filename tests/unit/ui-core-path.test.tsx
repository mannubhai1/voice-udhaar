// @vitest-environment jsdom
// TSK-024 UI and end-to-end core path (REQ-004, 005, 012, 013, 014, 015, 016, 024, 025).
import { readFileSync } from 'node:fs';
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Recognizer } from '../../src/speech/recognizer';
import { preloadLedger } from '../../src/ledger/preload';
import type { Ledger } from '../../src/ledger/types';
import type { StorageLike } from '../../src/hooks/useVoiceUdhaar';
import App from '../../src/ui/App';

const ORDER = 'Rohan ke naam pe 3 shikanji aur 1 sandwich';

let saved: Ledger[];
let spoken: string[];

function setup(initial: Ledger = preloadLedger()) {
  saved = [];
  spoken = [];
  const storage: StorageLike = {
    load: () => ({ ledger: initial, resetNotice: false }),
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

function type(text: string): void {
  fireEvent.change(screen.getByRole('textbox'), { target: { value: text } });
  fireEvent.click(screen.getByRole('button', { name: /^Send$/ }));
}

const haan = (): HTMLElement => screen.getByRole('button', { name: /^Yes$/ });
const entries = (): HTMLElement => screen.getByRole('region', { name: "Today's records" });

function saveOrder(): void {
  type(ORDER);
  fireEvent.click(haan());
}

beforeEach(() => {
  cleanup();
});
afterEach(() => {
  cleanup();
});

describe('[REQ-004][REQ-012][REQ-024][REQ-025] typed order, confirm, save', () => {
  it('shows a confirmation card with 140 rupees and tap buttons while confirming', () => {
    setup();
    type(ORDER);
    const card = screen.getByRole('region', { name: 'Confirmation' });
    expect(within(card).getAllByText('₹140').length).toBeGreaterThan(0);
    expect(within(card).getByText('3 × shikanji')).toBeTruthy();
    expect(within(card).getByText('1 × sandwich')).toBeTruthy();
    expect(within(card).getByRole('button', { name: /^Yes$/ })).toBeTruthy();
    expect(within(card).getByRole('button', { name: /^No$/ })).toBeTruthy();
    expect(saved).toHaveLength(0); // nothing written before Yes (REQ-012)
  });

  it('Yes saves and the entries list updates without reload', () => {
    setup();
    expect(within(entries()).getByText('No records today')).toBeTruthy();
    saveOrder();
    expect(saved).toHaveLength(1);
    expect(saved[0]!.entries).toHaveLength(1);
    expect(saved[0]!.entries[0]!.amount).toBe(140);
    expect(screen.queryByRole('region', { name: 'Confirmation' })).toBeNull();
    const list = entries();
    expect(within(list).getByText('Rohan')).toBeTruthy();
    expect(within(list).getByText('+₹140')).toBeTruthy();
    expect(within(list).getByText('saved')).toBeTruthy();
  });

  it('No discards the draft without saving', () => {
    setup();
    type(ORDER);
    fireEvent.click(screen.getByRole('button', { name: /^No$/ }));
    expect(saved).toHaveLength(0);
    expect(screen.queryByRole('region', { name: 'Confirmation' })).toBeNull();
  });
});

describe('[REQ-013][REQ-025] balance query', () => {
  it('shows the balance reply and the last records of the customer', () => {
    setup();
    saveOrder();
    type('Rohan kitna baaki');
    expect(screen.getByText('Rohan owes ₹140 in total.')).toBeTruthy();
    const view = screen.getByRole('region', { name: 'Recent records' });
    expect(within(view).getByText('Rohan')).toBeTruthy();
    expect(within(view).getByText('3 × shikanji, 1 × sandwich')).toBeTruthy();
    expect(within(view).getByText('+₹140')).toBeTruthy();
  });
});

describe('[REQ-014][REQ-025] payment', () => {
  it('confirms a payment and lists it, lowering the balance', () => {
    setup();
    saveOrder();
    type('Rohan ne 50 rupaye diye');
    const card = screen.getByRole('region', { name: 'Confirmation' });
    expect(within(card).getByText('₹50')).toBeTruthy();
    expect(within(card).getByText('₹90')).toBeTruthy(); // new balance
    fireEvent.click(haan());
    expect(saved.at(-1)!.payments).toHaveLength(1);
    expect(within(entries()).getByText('−₹50')).toBeTruthy();
    type('Rohan kitna baaki');
    expect(screen.getByText('Rohan owes ₹90 in total.')).toBeTruthy();
  });
});

describe('[REQ-015][REQ-025] undo', () => {
  it('soft-deletes the last record and shows it labelled deleted', () => {
    setup();
    saveOrder();
    type('hata do');
    const card = screen.getByRole('region', { name: 'Confirmation' });
    expect(within(card).getAllByText('₹140').length).toBeGreaterThan(0);
    fireEvent.click(haan());
    expect(saved.at(-1)!.entries[0]!.status).toBe('deleted');
    const list = entries();
    expect(within(list).getByText('deleted')).toBeTruthy(); // record stays visible, labelled
    expect(within(list).getByText('Rohan')).toBeTruthy();
    expect(within(list).queryByText('saved')).toBeNull();
  });
});

describe('[REQ-016][REQ-025] duplicate order warning', () => {
  it('warns on the same order within 30 minutes', () => {
    setup();
    saveOrder();
    type(ORDER);
    expect(screen.getByText(/You added this same order for Rohan \d+ minutes ago\. Add it again\?/)).toBeTruthy();
    expect(saved).toHaveLength(1); // not saved until confirmed
    expect(haan()).toBeTruthy();
  });
});

describe('[REQ-004][REQ-005] layout and labels', () => {
  it('mic button size token is 96 px and the button is present', () => {
    setup();
    const css = readFileSync('src/ui/theme.css', 'utf8');
    expect(css).toMatch(/--mic-size:\s*96px/);
    expect(css).toMatch(/\.mic-button\s*\{[^}]*width:\s*var\(--mic-size\)[^}]*height:\s*var\(--mic-size\)/);
    expect(screen.getByRole('button', { name: 'Start listening' })).toBeTruthy();
  });

  it('Transcript sits above the mic button', () => {
    const { container } = setup();
    const transcript = container.querySelector('.transcript') as HTMLElement;
    const mic = container.querySelector('.mic-button') as HTMLElement;
    expect(transcript).toBeTruthy();
    expect(
      transcript.compareDocumentPosition(mic) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it('labels are English only', () => {
    const { container } = setup();
    const labels = Array.from(container.querySelectorAll('.label')).map((el) => el.textContent ?? '');
    expect(labels.length).toBeGreaterThan(3);
    for (const l of labels) {
      expect(l).toMatch(/[A-Za-z]/);
      expect(l).not.toMatch(/[\u0900-\u097F]/);
    }
    expect(container.textContent).not.toMatch(/[\u0900-\u097F]/);
    expect(screen.getByText('Voice Udhaar')).toBeTruthy();
  });
});
