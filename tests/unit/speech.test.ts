// @vitest-environment jsdom
// TSK-037 (DES-011/012/013, REQ-005, REQ-022, REQ-023): speech wrappers against mocked browser APIs.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { detectCapabilities } from '../../src/speech/capabilities';
import { createRecognizer } from '../../src/speech/recognizer';
import { hasEnglishVoice, speak, subscribeEnglishVoice } from '../../src/speech/speaker';

class FakeSR {
  static instances: FakeSR[] = [];
  static throwFor: string[] = [];
  lang = '';
  interimResults = false;
  continuous = true;
  maxAlternatives = 0;
  started = false;
  onresult: ((e: unknown) => void) | null = null;
  onerror: ((e: { error: string }) => void) | null = null;
  onend: (() => void) | null = null;
  constructor() {
    FakeSR.instances.push(this);
  }
  start() {
    if (FakeSR.throwFor.includes(this.lang)) throw new Error('start failed');
    this.started = true;
  }
  stop() {
    this.onend?.();
  }
  abort() {}
}

type Voice = { lang: string; name: string };
function installSynth(initial: Voice[]) {
  let voices = initial;
  const handlers: Array<() => void> = [];
  const spoken: Array<{ voice: Voice; lang: string }> = [];
  const synth = {
    getVoices: () => voices,
    addEventListener: (_: string, h: () => void) => handlers.push(h),
    speak: (u: { voice: Voice; lang: string; onend?: () => void }) => {
      spoken.push(u);
      u.onend?.();
    },
  };
  class Utterance {
    voice: Voice | null = null;
    lang = '';
    onend?: () => void;
    onerror?: () => void;
    constructor(public text: string) {}
  }
  vi.stubGlobal('speechSynthesis', synth);
  vi.stubGlobal('SpeechSynthesisUtterance', Utterance);
  Object.defineProperty(window, 'speechSynthesis', { value: synth, configurable: true });
  return {
    spoken,
    setVoices(v: Voice[]) {
      voices = v;
      handlers.forEach((h) => h());
    },
  };
}

function recognizer(throwFor: string[] = []) {
  FakeSR.instances = [];
  FakeSR.throwFor = throwFor;
  const rec = createRecognizer({ SpeechRecognition: FakeSR });
  const error = vi.fn();
  rec.on({ error });
  return { rec, error };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('[REQ-005][REQ-023] recognizer start and retry', () => {
  it('starts with en-IN by default and configures interim results', () => {
    const { rec, error } = recognizer();
    rec.start();
    expect(FakeSR.instances).toHaveLength(1);
    expect(FakeSR.instances[0]!.lang).toBe('en-IN');
    expect(FakeSR.instances[0]!.interimResults).toBe(true);
    expect(FakeSR.instances[0]!.started).toBe(true);
    expect(error).not.toHaveBeenCalled();
  });

  it('retries once with hi-IN when en-IN fails to start', () => {
    const { rec, error } = recognizer(['en-IN']);
    rec.start();
    expect(FakeSR.instances.map((i) => i.lang)).toEqual(['en-IN', 'hi-IN']);
    expect(FakeSR.instances[1]!.started).toBe(true);
    expect(error).not.toHaveBeenCalled();
  });

  it('retries with hi-IN on language-not-supported from the engine', () => {
    const { rec, error } = recognizer();
    rec.start();
    FakeSR.instances[0]!.onerror!({ error: 'language-not-supported' });
    expect(FakeSR.instances.map((i) => i.lang)).toEqual(['en-IN', 'hi-IN']);
    expect(error).not.toHaveBeenCalled();
  });

  it('[REQ-005] reports permission-denied and does not retry', () => {
    const { rec, error } = recognizer();
    rec.start();
    FakeSR.instances[0]!.onerror!({ error: 'not-allowed' });
    expect(FakeSR.instances).toHaveLength(1);
    expect(error).toHaveBeenCalledWith('permission-denied');
  });

  it('[REQ-005] reports unsupported when there is no SpeechRecognition constructor', () => {
    const rec = createRecognizer({});
    const error = vi.fn();
    rec.on({ error });
    expect(rec.supported).toBe(false);
    rec.start();
    expect(error).toHaveBeenCalledWith('unsupported');
  });
});

describe('[REQ-005][REQ-023] capability detection', () => {
  it('flags an unsupported browser', () => {
    expect(detectCapabilities({ location: { hostname: 'localhost' } }).recognitionSupported).toBe(false);
  });

  it('flags an insecure non-localhost origin', () => {
    const c = detectCapabilities({
      SpeechRecognition: FakeSR,
      isSecureContext: false,
      location: { hostname: 'demo.example.com' },
    });
    expect(c.recognitionSupported).toBe(true);
    expect(c.secureContext).toBe(false);
  });

  it('accepts https and localhost origins', () => {
    expect(detectCapabilities({ isSecureContext: true, location: { hostname: 'demo.example.com' } }).secureContext).toBe(true);
    expect(detectCapabilities({ isSecureContext: false, location: { hostname: 'localhost' } }).secureContext).toBe(true);
  });
});

describe('[REQ-022][REQ-023] speaker voice selection', () => {
  it('speaks with the English voice at en-IN', () => {
    const env = installSynth([
      { lang: 'hi-IN', name: 'hindi' },
      { lang: 'en-IN', name: 'english' },
    ]);
    expect(hasEnglishVoice()).toBe(true);
    speak('namaste');
    expect(env.spoken[0]!.voice.name).toBe('english');
    expect(env.spoken[0]!.lang).toBe('en-IN');
  });

  it('with no English voice nothing is spoken, onEnd still fires, and detection reports false', () => {
    const env = installSynth([{ lang: 'hi-IN', name: 'hi' }]);
    const onEnd = vi.fn();
    expect(hasEnglishVoice()).toBe(false);
    expect(detectCapabilities(window).hasEnglishVoice).toBe(false);
    speak('namaste', { onEnd });
    expect(env.spoken).toHaveLength(0);
    expect(onEnd).toHaveBeenCalledTimes(1);
  });

  it('re-selects the voice and notifies subscribers on voiceschanged', () => {
    const env = installSynth([]);
    const changed = vi.fn();
    const unsub = subscribeEnglishVoice(changed);
    expect(hasEnglishVoice()).toBe(false);
    env.setVoices([{ lang: 'en-IN', name: 'late' }]);
    expect(changed).toHaveBeenCalled();
    expect(hasEnglishVoice()).toBe(true);
    speak('namaste');
    expect(env.spoken[0]!.voice.name).toBe('late');
    unsub();
  });

  it('does not throw when speechSynthesis is missing', () => {
    vi.stubGlobal('speechSynthesis', undefined);
    Object.defineProperty(window, 'speechSynthesis', { value: undefined, configurable: true });
    const onEnd = vi.fn();
    expect(() => speak('namaste', { onEnd })).not.toThrow();
    expect(onEnd).toHaveBeenCalledTimes(1);
    expect(hasEnglishVoice()).toBe(false);
  });
});
