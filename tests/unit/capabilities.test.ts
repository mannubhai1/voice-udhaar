import { describe, expect, it, vi } from 'vitest';
import { detectCapabilities } from '../../src/speech/capabilities';
import { createRecognizer } from '../../src/speech/recognizer';

class FakeSR {
  static instances: FakeSR[] = [];
  static failStartFor: string[] = [];
  lang = '';
  interimResults = false;
  continuous = false;
  maxAlternatives = 1;
  onresult: ((e: unknown) => void) | null = null;
  onerror: ((e: { error: string }) => void) | null = null;
  onend: (() => void) | null = null;
  constructor() {
    FakeSR.instances.push(this);
  }
  start() {
    if (FakeSR.failStartFor.includes(this.lang)) throw new Error('fail');
  }
  stop() {}
  abort() {}
}

describe('[REQ-005][REQ-023] capabilities', () => {
  it('detects support, secure context and English voice', () => {
    const c = detectCapabilities({
      webkitSpeechRecognition: FakeSR,
      isSecureContext: true,
      location: { hostname: 'example.com' },
      speechSynthesis: { getVoices: () => [{ lang: 'en-US' }, { lang: 'hi-IN' }] },
    });
    expect(c).toEqual({ recognitionSupported: true, secureContext: true, hasEnglishVoice: true });
  });
  it('treats localhost as secure and plain http hosts as insecure', () => {
    expect(detectCapabilities({ location: { hostname: 'localhost' } }).secureContext).toBe(true);
    expect(detectCapabilities({ location: { hostname: '127.0.0.1' } }).secureContext).toBe(true);
    const c = detectCapabilities({ isSecureContext: false, location: { hostname: '192.168.1.5' } });
    expect(c).toEqual({ recognitionSupported: false, secureContext: false, hasEnglishVoice: false });
  });
});

describe('[REQ-023] recognizer language retry', () => {
  const setup = (fail: string[]) => {
    FakeSR.instances = [];
    FakeSR.failStartFor = fail;
    const rec = createRecognizer({ SpeechRecognition: FakeSR });
    const error = vi.fn();
    rec.on({ error });
    return { rec, error };
  };
  it('retries once with hi-IN when en-IN start throws', () => {
    const { rec, error } = setup(['en-IN']);
    rec.start();
    expect(FakeSR.instances.map((i) => i.lang)).toEqual(['en-IN', 'hi-IN']);
    expect(error).not.toHaveBeenCalled();
  });
  it('surfaces the error when the retry also fails', () => {
    const { rec, error } = setup(['en-IN', 'hi-IN']);
    rec.start();
    expect(FakeSR.instances).toHaveLength(2);
    expect(error).toHaveBeenCalledTimes(1);
    expect(error).toHaveBeenCalledWith('start-failed');
  });
  it('retries on language-not-supported, then surfaces a second one', () => {
    const { rec, error } = setup([]);
    rec.start();
    FakeSR.instances[0].onerror!({ error: 'language-not-supported' });
    expect(FakeSR.instances.map((i) => i.lang)).toEqual(['en-IN', 'hi-IN']);
    expect(error).not.toHaveBeenCalled();
    FakeSR.instances[1].onerror!({ error: 'language-not-supported' });
    expect(FakeSR.instances).toHaveLength(2);
    expect(error).toHaveBeenCalledWith('language-not-supported');
  });
  it.each(['not-allowed', 'service-not-allowed'])('maps %s to permission-denied without retry', (code) => {
    const { rec, error } = setup([]);
    rec.start();
    FakeSR.instances[0].onerror!({ error: code });
    expect(FakeSR.instances).toHaveLength(1);
    expect(error).toHaveBeenCalledWith('permission-denied');
  });
});

