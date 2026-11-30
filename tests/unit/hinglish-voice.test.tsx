// @vitest-environment jsdom
// Hinglish voice input: hi-IN Devanagari transcripts, the language toggle and the mic wiring.
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { preloadLedger } from '../../src/ledger/preload';
import { parse } from '../../src/parser/parse';
import type { Intent, ParserContext } from '../../src/parser/types';
import type { Recognizer, RecognizerHandlers, RecognizerLang } from '../../src/speech/recognizer';
import { SPEECH_LANG_KEY } from '../../src/hooks/useVoiceUdhaar';
import App from '../../src/ui/App';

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
const p = (t: string, over: Partial<ParserContext> = {}): Intent => parse(t, ctx(over));

describe('[REQ-007][REQ-010] hi-IN Devanagari transcripts parse', () => {
  it('[REQ-010] order with "ऐड करो" and "के नाम पे"', () => {
    const i = p('रोहन के नाम पे 3 शिकंजी ऐड करो');
    expect(i).toMatchObject({ kind: 'add_order', customer: { status: 'resolved', customerId: 'cust-rohan' } });
    if (i.kind === 'add_order') expect(i.lines).toMatchObject([{ menuItemId: 'item-shikanji', quantity: 3 }]);
  });

  it.each(['एड करो', 'जोड़ो', 'जोड़ दो', 'लिखो', 'लिख दो', 'डालो'])('[REQ-010] add verb "%s"', (verb) => {
    const i = p(`अमन के खाते में 2 सैंडविच ${verb}`);
    expect(i).toMatchObject({ kind: 'add_order', customer: { status: 'resolved', customerId: 'cust-aman' } });
    if (i.kind === 'add_order') expect(i.lines).toMatchObject([{ menuItemId: 'item-sandwich', quantity: 2 }]);
  });

  it('[REQ-010] Devanagari spellings of items resolve', () => {
    const i = p('प्रिया के नाम पे 1 कोल्ड कॉफ़ी और 2 पानी ऐड करो');
    expect(i).toMatchObject({ kind: 'add_order', customer: { status: 'resolved', customerId: 'cust-priya' } });
    if (i.kind === 'add_order') expect(i.lines.map((l) => l.menuItemId)).toEqual(['item-cold-coffee', 'item-water']);
  });

  it('[REQ-013] "रोहन कितना बाकी"', () => {
    expect(p('रोहन कितना बाकी')).toMatchObject({ kind: 'balance_query', customer: { status: 'resolved', customerId: 'cust-rohan' } });
  });

  it.each(['रोहन कितना उधार', 'रोहन बैलेंस', 'रोहन कितना देना है'])('[REQ-013] balance phrase: %s', (t) => {
    expect(p(t)).toMatchObject({ kind: 'balance_query', customer: { status: 'resolved', customerId: 'cust-rohan' } });
  });

  it.each(['दिए', 'दिये', 'दे दिए'])('[REQ-014] payment verb "%s"', (verb) => {
    expect(p(`रोहन ने 200 रुपये ${verb}`)).toMatchObject({
      kind: 'payment',
      customer: { status: 'resolved', customerId: 'cust-rohan' },
      amount: 200,
    });
  });

  it('[REQ-014] payment with Devanagari number words and spelling variants of rupees', () => {
    expect(p('रोहन ने दो सौ रूपये दिए')).toMatchObject({ kind: 'payment', amount: 200 });
    expect(p('रोहन ने पांच सौ रुपए दिए')).toMatchObject({ kind: 'payment', amount: 500 });
    expect(p('रोहन ने पच्चीस रुपये दिए')).toMatchObject({ kind: 'payment', amount: 25 });
  });

  it.each([
    ['ग्यारह', 11], ['उन्नीस', 19], ['बीस', 20], ['पच्चीस', 25], ['तीस', 30], ['चालीस', 40],
    ['पचास', 50], ['साठ', 60], ['सत्तर', 70], ['अस्सी', 80], ['नब्बे', 90], ['सौ', 100],
    ['दो सौ', 200], ['पांच सौ', 500],
  ])('[REQ-007] number word %s = %i', (word, value) => {
    expect(p(`रोहन ने ${word} रुपये दिए`)).toMatchObject({ kind: 'payment', amount: value });
  });

  it.each(['हटा दो', 'हटाओ', 'डिलीट', 'अंडू'])('[REQ-015] undo "%s"', (t) => {
    expect(p(t)).toEqual({ kind: 'undo_last' });
  });

  it.each(['हाँ', 'हां', 'हा', 'जी', 'ठीक है', 'सही है'])('[REQ-010] yes "%s" while confirming', (t) => {
    expect(p(t, { dialogueState: 'confirming' })).toEqual({ kind: 'confirm_yes' });
  });

  it.each(['नहीं', 'ना'])('[REQ-010] no "%s" while confirming', (t) => {
    expect(p(t, { dialogueState: 'confirming' })).toEqual({ kind: 'confirm_no' });
  });

  it('[REQ-007] digits from hi-IN ("3 शिकंजी") still parse', () => {
    expect(p('रोहन 3 शिकंजी')).toMatchObject({ kind: 'add_order' });
  });
});

class FakeRecognizer implements Recognizer {
  supported = true;
  starts: Array<RecognizerLang | undefined> = [];
  handlers: Partial<RecognizerHandlers> = {};
  start = (lang?: RecognizerLang) => {
    this.starts.push(lang);
  };
  stop = () => undefined;
  on = (h: Partial<RecognizerHandlers>) => {
    this.handlers = h;
  };
}

function mount(rec: FakeRecognizer) {
  const storage = { load: () => ({ ledger: preloadLedger(), resetNotice: false }), save: () => ({ ok: true as const }), reset: () => preloadLedger() };
  const speaker = { speak: (_t: string, o?: { onEnd?: () => void }) => o?.onEnd?.() };
  return render(<App deps={{ recognizer: rec, speaker, storage }} />);
}

describe('[REQ-005][REQ-023] language toggle', () => {
  beforeEach(() => window.localStorage.removeItem(SPEECH_LANG_KEY));
  afterEach(cleanup);

  it('[REQ-005] defaults to Hinglish (hi-IN) and passes it to start', () => {
    const rec = new FakeRecognizer();
    mount(rec);
    expect(screen.getByRole('button', { name: 'Hinglish' }).getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(screen.getByRole('button', { name: /Start listening/ }));
    expect(rec.starts).toEqual(['hi-IN']);
  });

  it('[REQ-005] choosing English passes en-IN and persists under its own key', () => {
    const rec = new FakeRecognizer();
    mount(rec);
    fireEvent.click(screen.getByRole('button', { name: 'English' }));
    expect(window.localStorage.getItem(SPEECH_LANG_KEY)).toBe('en-IN');
    fireEvent.click(screen.getByRole('button', { name: /Start listening/ }));
    expect(rec.starts).toEqual(['en-IN']);
  });

  it('[REQ-005] restores the saved choice on mount', () => {
    window.localStorage.setItem(SPEECH_LANG_KEY, 'en-IN');
    const rec = new FakeRecognizer();
    mount(rec);
    expect(screen.getByRole('button', { name: 'English' }).getAttribute('aria-pressed')).toBe('true');
  });

  it('[REQ-005] ignores a corrupt saved value', () => {
    window.localStorage.setItem(SPEECH_LANG_KEY, 'fr-FR');
    mount(new FakeRecognizer());
    expect(screen.getByRole('button', { name: 'Hinglish' }).getAttribute('aria-pressed')).toBe('true');
  });
});

describe('[REQ-020] silence feedback', () => {
  afterEach(cleanup);

  it('[REQ-020] shows "Didn\'t catch that" once and does not restart the mic', () => {
    const rec = new FakeRecognizer();
    mount(rec);
    fireEvent.click(screen.getByRole('button', { name: /Start listening/ }));
    expect(rec.starts).toHaveLength(1);
    act(() => rec.handlers.silence?.());
    act(() => rec.handlers.end?.());
    expect(screen.getByText("Didn't catch that. Tap the mic and try again.")).toBeTruthy();
    expect(rec.starts).toHaveLength(1);
  });

  it('[REQ-005] shows interim text, then final text, in the transcript', () => {
    const rec = new FakeRecognizer();
    mount(rec);
    fireEvent.click(screen.getByRole('button', { name: /Start listening/ }));
    act(() => rec.handlers.interim?.('रोहन के'));
    expect(screen.getByText('रोहन के')).toBeTruthy();
    act(() => rec.handlers.final?.('रोहन कितना बाकी', 0.9));
    expect(screen.getByText('रोहन कितना बाकी')).toBeTruthy();
  });

  it('[REQ-023] shows a recognizer error message', () => {
    const rec = new FakeRecognizer();
    mount(rec);
    fireEvent.click(screen.getByRole('button', { name: /Start listening/ }));
    act(() => rec.handlers.error?.('network'));
    expect(screen.getByRole('alert').textContent).toMatch(/internet connection/);
  });
});

describe('[REQ-023] one-time language fallback from hi-IN', () => {
  it('[REQ-023] a hi-IN start failure retries once with en-IN, then surfaces the error', async () => {
    const { createRecognizer } = await import('../../src/speech/recognizer');
    const langs: string[] = [];
    class Failing {
      lang = '';
      onresult = null;
      onerror = null;
      onend = null;
      constructor() {
        langs.push('new');
      }
      start() {
        langs.push(this.lang);
        throw new Error('nope');
      }
      stop() {}
      abort() {}
    }
    const rec = createRecognizer({ SpeechRecognition: Failing });
    const errors: string[] = [];
    rec.on({ error: (k) => errors.push(k) });
    rec.start('hi-IN');
    expect(langs.filter((l) => l !== 'new')).toEqual(['hi-IN', 'en-IN']);
    expect(errors).toEqual(['start-failed']);
  });
});
