// @vitest-environment jsdom
// TSK-032 similar names, unknown customer and disambiguation (REQ-018, REQ-011).
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import type { Recognizer } from '../../src/speech/recognizer';
import { preloadLedger } from '../../src/ledger/preload';
import type { Ledger } from '../../src/ledger/types';
import type { StorageLike } from '../../src/hooks/useVoiceUdhaar';
import App from '../../src/ui/App';

let saved: Ledger[] = [];
function setup() {
  saved = [];
  const storage: StorageLike = {
    load: () => ({ ledger: preloadLedger(), resetNotice: false }),
    save: (l) => {
      saved.push(l);
      return { ok: true };
    },
    reset: () => preloadLedger(),
  };
  const recognizer: Recognizer = { supported: true, start: () => undefined, stop: () => undefined, on: () => undefined };
  const speaker = { speak: (_t: string, o?: { onEnd?: () => void }) => o?.onEnd?.() };
  return render(<App deps={{ recognizer, speaker, storage }} />);
}
function type(text: string): void {
  fireEvent.change(screen.getByRole('textbox'), { target: { value: text } });
  fireEvent.click(screen.getByRole('button', { name: /^Send$/ }));
}
afterEach(cleanup);

describe('[REQ-018] ambiguous customer', () => {
  it('shows candidate buttons; choosing one resumes the order read-back', () => {
    setup();
    type('Rohin ke naam pe 2 shikanji');
    expect(screen.getByText('Rohan or Rohit?')).toBeTruthy();
    expect(saved).toHaveLength(0);
    fireEvent.click(screen.getByRole('button', { name: /Rohit/ }));
    expect(screen.getAllByText(/Rohit/).length).toBeGreaterThan(0);
    expect(screen.queryByText('Rohan or Rohit?')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /^Yes$/ }));
    expect(saved).toHaveLength(1);
    expect(saved[0].entries.at(-1)?.customerId).toBe('cust-rohit');
  });
  it('a typed candidate name picks that customer', () => {
    setup();
    type('Rohin ke naam pe 2 shikanji');
    type('Rohan');
    fireEvent.click(screen.getByRole('button', { name: /^Yes$/ }));
    expect(saved[0].entries.at(-1)?.customerId).toBe('cust-rohan');
  });
});

describe('[REQ-011] unknown customer', () => {
  it('asks to create, adds the customer on Yes and resumes the order', () => {
    setup();
    type('Zebulon ke naam pe 2 shikanji');
    expect(screen.getByText('Create a new customer?')).toBeTruthy();
    expect(saved).toHaveLength(0);
    fireEvent.click(screen.getByRole('button', { name: /^Yes$/ }));
    expect(saved).toHaveLength(1);
    expect(saved[0].customers.some((c) => c.name === 'Zebulon')).toBe(true);
    // The resumed order now waits for its own confirmation.
    fireEvent.click(screen.getByRole('button', { name: /^Yes$/ }));
    expect(saved).toHaveLength(2);
    const id = saved[1].customers.find((c) => c.name === 'Zebulon')?.id;
    expect(saved[1].entries.at(-1)?.customerId).toBe(id);
  });
  it('Try again discards without writing', () => {
    setup();
    type('Zebulon ke naam pe 2 shikanji');
    fireEvent.click(screen.getByRole('button', { name: /Try again/ }));
    expect(saved).toHaveLength(0);
    expect(screen.queryByText('Create a new customer?')).toBeNull();
  });
});
