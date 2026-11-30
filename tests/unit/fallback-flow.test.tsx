// @vitest-environment jsdom
// TSK-037 (REQ-005, REQ-022, REQ-023, REQ-025; DES-011/012/013/015): tap flow with and without voice.
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import type { Recognizer, RecognizerHandlers } from '../../src/speech/recognizer';
import { preloadLedger } from '../../src/ledger/preload';
import type { Ledger } from '../../src/ledger/types';
import type { StorageLike } from '../../src/hooks/useVoiceUdhaar';
import App from '../../src/ui/App';

const ORDER = 'Rohan ke naam pe 3 shikanji aur 1 sandwich';
let saved: Ledger[] = [];
let handlers: Partial<RecognizerHandlers> = {};

function setup(opts: { voice: boolean; noEnglishVoice?: boolean }) {
  saved = [];
  handlers = {};
  const storage: StorageLike = {
    load: () => ({ ledger: preloadLedger(), resetNotice: false }),
    save: (l) => {
      saved.push(l);
      return { ok: true };
    },
    reset: () => preloadLedger(),
  };
  const recognizer: Recognizer = {
    supported: opts.voice,
    start: () => undefined,
    stop: () => undefined,
    on: (h) => {
      handlers = h;
    },
  };
  const speaker = {
    speak: (_t: string, o?: { onEnd?: () => void }) => o?.onEnd?.(),
    hasEnglishVoice: () => !opts.noEnglishVoice,
  };
  return render(<App deps={{ recognizer, speaker, storage }} />);
}

function type(text: string): void {
  fireEvent.change(screen.getByRole('textbox'), { target: { value: text } });
  fireEvent.click(screen.getByRole('button', { name: /^Send$/ }));
}
const haan = (): HTMLElement => screen.getByRole('button', { name: /^Yes$/ });
const nahi = (): HTMLElement => screen.getByRole('button', { name: /^No$/ });
const expectYesNo = (): void => {
  expect(haan()).toBeTruthy();
  expect(nahi()).toBeTruthy();
};

afterEach(cleanup);

const MODES: Array<[string, { voice: boolean; noEnglishVoice?: boolean }]> = [
  ['Fallback_Mode (no recognizer)', { voice: false }],
  ['voice available', { voice: true }],
  ['voice available but no English voice', { voice: true, noEnglishVoice: true }],
];

describe.each(MODES)('[REQ-005][REQ-022][REQ-023] Yes/No for every pending confirmation: %s', (_n, mode) => {
  it('order', () => {
    setup(mode);
    type(ORDER);
    expectYesNo();
    fireEvent.click(nahi());
    expect(saved).toHaveLength(0);
    expect(screen.queryByRole('button', { name: /^Yes$/ })).toBeNull();
  });

  it('duplicate warning', () => {
    setup(mode);
    type(ORDER);
    fireEvent.click(haan());
    type(ORDER);
    expect(screen.getByText(/same order for Rohan \d+ minutes ago/)).toBeTruthy();
    expectYesNo();
    fireEvent.click(nahi());
    expect(saved).toHaveLength(1);
  });

  it('payment', () => {
    setup(mode);
    type('Rohan ne 50 rupaye diye');
    expectYesNo();
    fireEvent.click(haan());
    expect(saved.at(-1)!.payments).toHaveLength(1);
  });

  it('undo', () => {
    setup(mode);
    type(ORDER);
    fireEvent.click(haan());
    type('hata do');
    expectYesNo();
    fireEvent.click(nahi());
    expect(saved).toHaveLength(1);
    expect(saved[0]!.entries[0]!.status).not.toBe('deleted');
  });

  it('new_customer (setup)', () => {
    setup(mode);
    type('naya customer Amit');
    expectYesNo();
    fireEvent.click(haan());
    expect(saved.at(-1)!.customers.some((c) => c.name === 'Amit')).toBe(true);
  });

  it('new_customer from an unknown name offers Yes and a retry button', () => {
    setup(mode);
    type('Zebulon ke naam pe 2 shikanji');
    expect(haan()).toBeTruthy();
    expect(screen.getByRole('button', { name: /Try again/ })).toBeTruthy();
  });

  it('add_menu_item (setup)', () => {
    setup(mode);
    type('Menu mein chai add karo, 15 rupaye');
    expectYesNo();
    fireEvent.click(haan());
    expect(saved.at(-1)!.menu.some((m) => m.name === 'chai' && m.price === 15)).toBe(true);
  });

  it('disambiguation shows one button per candidate', () => {
    setup(mode);
    type('Rohin ke naam pe 2 shikanji');
    expect(screen.getByRole('button', { name: /Rohan/ })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Rohit/ }));
    expectYesNo();
  });
});

describe('[REQ-005][REQ-023] low_confidence confirmation (voice transcript)', () => {
  it.each(MODES.slice(1))('renders Yes and No: %s', (_n, mode) => {
    setup(mode);
    act(() => handlers.final?.('rohan ke naam pe do chai', 0.2));
    expect(screen.getByRole('region', { name: 'Yes or no' })).toBeTruthy();
    expectYesNo();
    fireEvent.click(nahi());
    expect(saved).toHaveLength(0);
  });
});

describe('[REQ-005][REQ-023][REQ-025] full flow through typing and taps in Fallback_Mode', () => {
  it('shows the fallback notice and the typed input stays available', () => {
    setup({ voice: false });
    expect(screen.getByRole('textbox')).toBeTruthy();
    expect(screen.getAllByText(/Mic unavailable|not supported|unsupported/i).length).toBeGreaterThan(0);
  });

  it('order, payment, balance, undo, duplicate guard and setup all work', () => {
    setup({ voice: false });
    // order
    type(ORDER);
    expect(within(screen.getByRole('region', { name: 'Confirmation' })).getAllByText('₹140').length).toBeGreaterThan(0);
    fireEvent.click(haan());
    expect(saved.at(-1)!.entries).toHaveLength(1);
    // duplicate guard: No leaves a single entry
    type(ORDER);
    expect(screen.getByText(/same order for Rohan \d+ minutes ago/)).toBeTruthy();
    fireEvent.click(nahi());
    expect(saved).toHaveLength(1);
    // payment
    type('Rohan ne 50 rupaye diye');
    fireEvent.click(haan());
    expect(saved.at(-1)!.payments).toHaveLength(1);
    // balance
    type('Rohan kitna baaki');
    expect(screen.getByText('Rohan owes ₹90 in total.')).toBeTruthy();
    // undo the payment, then the balance is 140 again
    type('hata do');
    fireEvent.click(haan());
    expect(saved.at(-1)!.payments[0]!.status).toBe('deleted');
    type('Rohan kitna baaki');
    expect(screen.getByText('Rohan owes ₹140 in total.')).toBeTruthy();
    // setup: customer and menu item
    type('naya customer Amit');
    fireEvent.click(haan());
    type('Menu mein chai add karo, 15 rupaye');
    fireEvent.click(haan());
    const last = saved.at(-1)!;
    expect(last.customers.some((c) => c.name === 'Amit')).toBe(true);
    expect(last.menu.some((m) => m.name === 'chai')).toBe(true);
  });
});
