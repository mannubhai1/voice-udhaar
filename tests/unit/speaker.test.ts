// @vitest-environment jsdom
// TSK-036 (REQ-022, DES-012/013): English voice selection and no-voice behaviour.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { hasEnglishVoice, speak, subscribeEnglishVoice } from '../../src/speech/speaker';

type Voice = { lang: string; name: string };

function installSynth(initial: Voice[]) {
  let voices = initial;
  const handlers: Array<() => void> = [];
  const spoken: Array<{ voice: Voice }> = [];
  const synth = {
    getVoices: () => voices,
    addEventListener: (_: string, h: () => void) => handlers.push(h),
    speak: (u: { voice: Voice; onend?: () => void }) => {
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

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('[REQ-022][REQ-023] speaker English voice', () => {
  it('prefers en-IN over other en voices and ignores non-English', () => {
    const env = installSynth([
      { lang: 'hi-IN', name: 'hi' },
      { lang: 'en-US', name: 'en-us' },
      { lang: 'en-IN', name: 'en-in' },
    ]);
    expect(hasEnglishVoice()).toBe(true);
    speak('hello');
    expect(env.spoken[0].voice.name).toBe('en-in');
  });

  it('with no English voice: no-op, hasEnglishVoice false, onEnd still fires; re-selects on voiceschanged', () => {
    const env = installSynth([{ lang: 'hi-IN', name: 'hi' }]);
    const onEnd = vi.fn();
    const changed = vi.fn();
    const unsub = subscribeEnglishVoice(changed);
    expect(hasEnglishVoice()).toBe(false);
    speak('namaste', { onEnd });
    expect(env.spoken).toHaveLength(0);
    expect(onEnd).toHaveBeenCalledTimes(1);

    env.setVoices([{ lang: 'en-IN', name: 'late' }]);
    expect(changed).toHaveBeenCalled();
    expect(hasEnglishVoice()).toBe(true);
    speak('namaste');
    expect(env.spoken[0].voice.name).toBe('late');
    unsub();
  });
});
