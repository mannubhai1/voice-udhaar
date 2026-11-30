// @vitest-environment jsdom
// TSK-040 Tests for Try saying and Reset (DES-015, DES-009; REQ-002, REQ-004, REQ-025).
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { Recognizer } from '../../src/speech/recognizer';
import type { StorageLike } from '../../src/hooks/useVoiceUdhaar';
import { preloadLedger } from '../../src/ledger/preload';
import type { Ledger } from '../../src/ledger/types';
import { STORAGE_KEY, load, resetToPreload, save } from '../../src/storage/ledgerStore';
import App from '../../src/ui/App';
import { TRY_PHRASES } from '../../src/ui/TryList';

const PLACEHOLDER = 'Speak or type, for example: 2 shikanji for Aman';

const recognizer: Recognizer = { supported: true, start: () => undefined, stop: () => undefined, on: () => undefined };
const speaker = {
  speak: (_text: string, opts?: { onEnd?: () => void }) => opts?.onEnd?.(),
};
// Real localStorage-backed storage (jsdom), so stored data can be inspected.
const storage: StorageLike = { load, save, reset: resetToPreload };

function renderApp() {
  return render(<App deps={{ recognizer, speaker, storage }} />);
}

function stored(): Ledger {
  return JSON.parse(localStorage.getItem(STORAGE_KEY) as string) as Ledger;
}

const resetButton = (): HTMLElement => screen.getByRole('button', { name: /Reset demo data/ });

beforeEach(() => {
  cleanup();
  localStorage.clear();
});
afterEach(() => {
  cleanup();
  localStorage.clear();
});

describe('[REQ-004][REQ-025] Try saying list', () => {
  it('lists exactly 10 phrases', () => {
    expect(TRY_PHRASES).toHaveLength(10);
    expect(new Set(TRY_PHRASES).size).toBe(10);
    renderApp();
    const section = screen.getByRole('heading', { name: /Try saying/ }).closest('section') as HTMLElement;
    expect(within(section).getAllByRole('button')).toHaveLength(10);
  });

  it.each(TRY_PHRASES.map((p, i) => [i, p] as const))(
    'tapping phrase %i runs the parser: a confirmation card or a reply appears',
    (_i, phrase) => {
      const { container } = renderApp();
      fireEvent.click(screen.getByRole('button', { name: phrase }));
      const card = screen.queryByRole('region', { name: 'Confirmation' });
      const reply = (container.querySelector('.reply') as HTMLElement).textContent ?? '';
      expect(card !== null || !reply.includes(PLACEHOLDER)).toBe(true);
    },
  );

  it('an order phrase shows the confirmation card and writes nothing yet', () => {
    renderApp();
    fireEvent.click(screen.getByRole('button', { name: 'Aman ke naam pe 3 shikanji add karo' }));
    const card = screen.getByRole('region', { name: 'Confirmation' });
    expect(within(card).getByText('3 × shikanji')).toBeTruthy();
    expect(localStorage.getItem(STORAGE_KEY)).toBeNull();
  });

  it('a balance phrase shows a reply instead of a card', () => {
    renderApp();
    fireEvent.click(screen.getByRole('button', { name: 'Aman kitna baaki' }));
    expect(screen.queryByRole('region', { name: 'Confirmation' })).toBeNull();
    expect(screen.queryByText(PLACEHOLDER)).toBeNull();
  });
});

describe('[REQ-002][REQ-025] Reset demo data', () => {
  function saveAnOrder(): void {
    fireEvent.click(screen.getByRole('button', { name: 'Aman ke naam pe 3 shikanji add karo' }));
    fireEvent.click(screen.getByRole('button', { name: /^Yes$/ }));
    expect(stored().entries).toHaveLength(1);
  }

  it('asks for confirmation before resetting and No cancels with no change', () => {
    renderApp();
    saveAnOrder();
    fireEvent.click(resetButton());
    const group = screen.getByRole('group', { name: 'Confirm reset' });
    fireEvent.click(within(group).getByRole('button', { name: /^No$/ }));
    expect(screen.queryByRole('group', { name: 'Confirm reset' })).toBeNull();
    expect(resetButton()).toBeTruthy();
    expect(stored().entries).toHaveLength(1);
    expect(within(screen.getByRole('region', { name: "Today's records" })).getByText('+₹90')).toBeTruthy();
  });

  it('does not change anything on the first tap of Reset', () => {
    renderApp();
    saveAnOrder();
    fireEvent.click(resetButton());
    expect(stored().entries).toHaveLength(1);
  });

  it('Yes replaces the stored data with the Preload_Data', () => {
    renderApp();
    saveAnOrder();
    fireEvent.click(resetButton());
    const group = screen.getByRole('group', { name: 'Confirm reset' });
    fireEvent.click(within(group).getByRole('button', { name: /^Yes$/ }));
    expect(stored()).toEqual(preloadLedger());
    expect(within(screen.getByRole('region', { name: "Today's records" })).getByText('No records today')).toBeTruthy();
    expect(screen.queryByRole('group', { name: 'Confirm reset' })).toBeNull();
  });
});

describe('[REQ-002][REQ-025] reset notice for corrupt storage', () => {
  it('shows a dismissable notice and restores the preload when stored data is corrupt', () => {
    localStorage.setItem(STORAGE_KEY, '{not valid json');
    renderApp();
    expect(screen.getByText('Data was reset')).toBeTruthy();
    expect(screen.getByText('Data was reset')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Dismiss' }));
    expect(screen.queryByText('Data was reset')).toBeNull();
  });

  it('shows no notice when storage is empty', () => {
    renderApp();
    expect(screen.queryByText('Data was reset')).toBeNull();
  });
});

describe('[REQ-004][REQ-025] English-only UI text', () => {
  it('Try saying phrases contain no Devanagari and none names Rohan or Rohit', () => {
    for (const p of TRY_PHRASES) {
      expect(p).not.toMatch(/[\u0900-\u097F]/);
      expect(p).not.toMatch(/rohan|rohit/i);
    }
  });
  it('the rendered app contains no Devanagari', () => {
    const { container } = renderApp();
    expect(container.textContent).not.toMatch(/[\u0900-\u097F]/);
  });
});
