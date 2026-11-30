import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SILENCE_TIMEOUT_MS, createRecognizer } from '../../src/speech/recognizer';

class FakeSR {
  static last: FakeSR | null = null;
  lang = '';
  interimResults = false;
  continuous = false;
  maxAlternatives = 1;
  onresult: ((e: unknown) => void) | null = null;
  onerror: ((e: { error: string }) => void) | null = null;
  onend: (() => void) | null = null;
  onstart: (() => void) | null = null;
  onaudiostart: (() => void) | null = null;
  onspeechstart: (() => void) | null = null;
  onsoundstart: (() => void) | null = null;
  stops = 0;
  constructor() {
    FakeSR.last = this;
  }
  start() {}
  stop() {
    this.stops++;
  }
  abort() {}
}

/** An engine without onaudiostart (the property does not exist on the instance). */
class NoAudioStartSR {
  static last: NoAudioStartSR | null = null;
  lang = '';
  interimResults = false;
  continuous = false;
  maxAlternatives = 1;
  onresult: ((e: unknown) => void) | null = null;
  onerror: ((e: { error: string }) => void) | null = null;
  onend: (() => void) | null = null;
  onstart: (() => void) | null = null;
  constructor() {
    NoAudioStartSR.last = this;
  }
  start() {}
  stop() {}
  abort() {}
}

const result = (text: string, isFinal: boolean) => ({
  resultIndex: 0,
  results: [Object.assign([{ transcript: text, confidence: 0.9 }], { isFinal, length: 1 })],
});

describe('[REQ-020] recognizer silence timer', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('[REQ-020] the window is 8000 ms', () => {
    expect(SILENCE_TIMEOUT_MS).toBe(8000);
  });

  it('[REQ-020] is not armed by start(); only audiostart arms it', () => {
    const rec = createRecognizer({ SpeechRecognition: FakeSR });
    const silence = vi.fn();
    rec.on({ silence });
    rec.start();
    vi.advanceTimersByTime(SILENCE_TIMEOUT_MS * 3);
    expect(silence).not.toHaveBeenCalled();
    FakeSR.last!.onaudiostart!();
    vi.advanceTimersByTime(SILENCE_TIMEOUT_MS - 1);
    expect(silence).not.toHaveBeenCalled();
    vi.advanceTimersByTime(1);
    expect(silence).toHaveBeenCalledTimes(1);
    expect(FakeSR.last!.stops).toBe(1);
  });

  it('[REQ-020] emits silence once, stops, and can start again', () => {
    const rec = createRecognizer({ SpeechRecognition: FakeSR });
    const silence = vi.fn();
    rec.on({ silence });
    rec.start();
    FakeSR.last!.onaudiostart!();
    vi.advanceTimersByTime(SILENCE_TIMEOUT_MS);
    expect(silence).toHaveBeenCalledTimes(1);
    // The engine ending after the timer stop must not emit a second silence.
    FakeSR.last!.onend!();
    expect(silence).toHaveBeenCalledTimes(1);
    rec.start();
    FakeSR.last!.onaudiostart!();
    vi.advanceTimersByTime(SILENCE_TIMEOUT_MS);
    expect(silence).toHaveBeenCalledTimes(2);
  });

  it.each(['onspeechstart', 'onsoundstart'] as const)('[REQ-020] %s clears the timer', (hook) => {
    const rec = createRecognizer({ SpeechRecognition: FakeSR });
    const silence = vi.fn();
    rec.on({ silence });
    rec.start();
    FakeSR.last!.onaudiostart!();
    vi.advanceTimersByTime(SILENCE_TIMEOUT_MS - 1000);
    FakeSR.last![hook]!();
    vi.advanceTimersByTime(SILENCE_TIMEOUT_MS * 3);
    expect(silence).not.toHaveBeenCalled();
  });

  it('[REQ-020] is cleared by the first interim result', () => {
    const rec = createRecognizer({ SpeechRecognition: FakeSR });
    const silence = vi.fn();
    rec.on({ silence, interim: () => undefined });
    rec.start();
    FakeSR.last!.onaudiostart!();
    FakeSR.last!.onresult!(result('ro', false));
    vi.advanceTimersByTime(SILENCE_TIMEOUT_MS * 2);
    expect(silence).not.toHaveBeenCalled();
  });

  it('[REQ-020] falls back to onstart when the engine has no onaudiostart', () => {
    const rec = createRecognizer({ SpeechRecognition: NoAudioStartSR });
    const silence = vi.fn();
    rec.on({ silence });
    rec.start();
    vi.advanceTimersByTime(SILENCE_TIMEOUT_MS * 2);
    expect(silence).not.toHaveBeenCalled();
    NoAudioStartSR.last!.onstart!();
    vi.advanceTimersByTime(SILENCE_TIMEOUT_MS);
    expect(silence).toHaveBeenCalledTimes(1);
  });

  it('[REQ-020] onstart does not arm the timer when onaudiostart exists', () => {
    const rec = createRecognizer({ SpeechRecognition: FakeSR });
    const silence = vi.fn();
    rec.on({ silence });
    rec.start();
    FakeSR.last!.onstart!();
    vi.advanceTimersByTime(SILENCE_TIMEOUT_MS * 2);
    expect(silence).not.toHaveBeenCalled();
  });

  it('[REQ-020] maps engine no-speech to a single silence, not error, even when onend follows', () => {
    const rec = createRecognizer({ SpeechRecognition: FakeSR });
    const silence = vi.fn();
    const error = vi.fn();
    rec.on({ silence, error });
    rec.start();
    FakeSR.last!.onerror!({ error: 'no-speech' });
    FakeSR.last!.onend!();
    expect(silence).toHaveBeenCalledTimes(1);
    expect(error).not.toHaveBeenCalled();
  });

  it('[REQ-020] an engine end with nothing heard emits silence once, then end', () => {
    const rec = createRecognizer({ SpeechRecognition: FakeSR });
    const order: string[] = [];
    rec.on({ silence: () => order.push('silence'), end: () => order.push('end') });
    rec.start();
    FakeSR.last!.onend!();
    expect(order).toEqual(['silence', 'end']);
  });

  it('[REQ-020] an engine end after a result is not silence', () => {
    const rec = createRecognizer({ SpeechRecognition: FakeSR });
    const silence = vi.fn();
    rec.on({ silence, final: () => undefined });
    rec.start();
    FakeSR.last!.onresult!(result('hello', true));
    FakeSR.last!.onend!();
    expect(silence).not.toHaveBeenCalled();
  });

  it('[REQ-020] an engine end after speech started (no result yet) is not silence', () => {
    const rec = createRecognizer({ SpeechRecognition: FakeSR });
    const silence = vi.fn();
    rec.on({ silence });
    rec.start();
    FakeSR.last!.onspeechstart!();
    FakeSR.last!.onend!();
    expect(silence).not.toHaveBeenCalled();
  });

  it('[REQ-020] a caller stop() is not silence', () => {
    const rec = createRecognizer({ SpeechRecognition: FakeSR });
    const silence = vi.fn();
    rec.on({ silence });
    rec.start();
    rec.stop();
    FakeSR.last!.onend!();
    expect(silence).not.toHaveBeenCalled();
  });

  it('[REQ-020] an engine error followed by end is not also silence', () => {
    const rec = createRecognizer({ SpeechRecognition: FakeSR });
    const silence = vi.fn();
    const error = vi.fn();
    rec.on({ silence, error });
    rec.start();
    FakeSR.last!.onerror!({ error: 'network' });
    FakeSR.last!.onend!();
    expect(error).toHaveBeenCalledWith('network');
    expect(silence).not.toHaveBeenCalled();
  });
});
