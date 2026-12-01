// @vitest-environment jsdom
// REQ-011: names spoken or typed in Devanagari reach the UI in Roman letters.
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { StorageLike } from '../../src/hooks/useVoiceUdhaar';
import { preloadLedger } from '../../src/ledger/preload';
import type { Ledger } from '../../src/ledger/types';
import type { Recognizer } from '../../src/speech/recognizer';
import App from '../../src/ui/App';

let saved: Ledger[];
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
  const speaker = { speak: (_t: string, opts?: { onEnd?: () => void }) => opts?.onEnd?.() };
  return render(<App deps={{ recognizer, speaker, storage }} />);
}
function type(text: string): void {
  fireEvent.change(screen.getByRole('textbox'), { target: { value: text } });
  fireEvent.click(screen.getByRole('button', { name: /^Send$/ }));
}
const yes = (): void => void fireEvent.click(screen.getByRole('button', { name: /^Yes$/ }));
const reply = (): string => document.querySelector('section.reply')?.textContent ?? '';
const records = (): HTMLElement => screen.getByRole('region', { name: "Today's records" });

beforeEach(() => cleanup());
afterEach(() => cleanup());

describe('REQ-011', () => {
  it('[REQ-011][REQ-017] "नया ग्राहक अमित" asks about Amit, saves Amit, and a later Devanagari order resolves to Amit', () => {
    setup();
    type('नया ग्राहक अमित');
    expect(reply()).toContain('Create new customer Amit?');
    expect(reply()).not.toMatch(/[\u0900-\u097F]/);
    yes();
    expect(saved.at(-1)?.customers.at(-1)).toMatchObject({ name: 'Amit', synonyms: ['अमित'] });

    type('अमित के लिए 2 शिकंजी');
    const card = screen.getByRole('region', { name: 'Confirmation' });
    expect(within(card).getByText('Amit')).toBeTruthy();
    expect(within(card).getByText('2 × shikanji')).toBeTruthy();
    expect(reply()).toContain('Amit, 2 shikanji');
    yes();
    expect(within(records()).getByText('Amit')).toBeTruthy();
    expect(records().textContent).not.toMatch(/[\u0900-\u097F]/);
    expect(saved.at(-1)?.customers.filter((c) => c.name === 'Amit')).toHaveLength(1);
  });

  it('[REQ-011][REQ-018] unknown Devanagari customer in an order is created as Mannu and the order resumes', () => {
    setup();
    type('मन्नू के लिए 5 शिकंजी');
    expect(reply()).toBe('Create a new customer?');
    yes();
    expect(saved.at(-1)?.customers.at(-1)).toMatchObject({ name: 'Mannu', synonyms: ['मन्नू'] });
    const card = screen.getByRole('region', { name: 'Confirmation' });
    expect(within(card).getByText('Mannu')).toBeTruthy();
    yes();
    expect(within(records()).getByText('Mannu')).toBeTruthy();
    expect(records().textContent).not.toMatch(/[\u0900-\u097F]/);
  });

  it('[REQ-011][REQ-017] "मेनू में चाय जोड़ो, 15 रुपये" adds "chai" and Devanagari orders still resolve', () => {
    setup();
    type('मेनू में चाय जोड़ो, 15 रुपये');
    expect(reply()).toContain('Add chai to the menu at ₹15?');
    yes();
    expect(saved.at(-1)?.menu.at(-1)).toMatchObject({ name: 'chai', price: 15, synonyms: ['चाय'] });
    type('रोहन के लिए 2 चाय');
    expect(within(screen.getByRole('region', { name: 'Confirmation' })).getByText('2 × chai')).toBeTruthy();
  });

  it('[REQ-011][REQ-017] a Devanagari spelling of an existing customer is reported as already existing', () => {
    setup();
    type('नया ग्राहक रोहन');
    expect(reply()).toContain('Rohan');
    expect(reply()).toMatch(/already exists/);
  });
});
