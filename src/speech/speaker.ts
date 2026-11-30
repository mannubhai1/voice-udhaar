// DES-012: Speaker wrapper (REQ-022, REQ-020). Never throws.

export interface SpeakOptions {
  onEnd?(): void;
}

interface SpeakerEnv {
  speechSynthesis?: SpeechSynthesis;
}

let speaking = false;
let englishVoice: SpeechSynthesisVoice | null = null;
let subscribed: SpeechSynthesis | null = null;

function getSynth(): SpeechSynthesis | undefined {
  try {
    if (typeof window === 'undefined') return undefined;
    const w = window as unknown as SpeakerEnv;
    return w.speechSynthesis ?? undefined;
  } catch {
    return undefined;
  }
}

function pickEnglishVoice(synth: SpeechSynthesis): SpeechSynthesisVoice | null {
  let voices: SpeechSynthesisVoice[] = [];
  try {
    voices = synth.getVoices() ?? [];
  } catch {
    return null;
  }
  const english = voices.filter((v) => typeof v.lang === 'string' && v.lang.toLowerCase().startsWith('en'));
  return english.find((v) => v.lang.replace('_', '-').toLowerCase() === 'en-in') ?? english[0] ?? null;
}

// Voices may load late; re-evaluate on `voiceschanged`.
const listeners = new Set<() => void>();

function notify(): void {
  for (const l of Array.from(listeners)) {
    try {
      l();
    } catch {
      /* ignore */
    }
  }
}

function refresh(synth: SpeechSynthesis): void {
  englishVoice = pickEnglishVoice(synth);
  if (subscribed !== synth) {
    subscribed = synth;
    try {
      synth.addEventListener?.('voiceschanged', () => {
        englishVoice = pickEnglishVoice(synth);
        notify();
      });
    } catch {
      /* ignore */
    }
  }
}

/**
 * Calls `listener` whenever the browser reports a voice list change (`voiceschanged`),
 * so the UI can re-read hasEnglishVoice(). Returns an unsubscribe function. Never throws.
 */
export function subscribeEnglishVoice(listener: () => void): () => void {
  listeners.add(listener);
  const synth = getSynth();
  if (synth) refresh(synth); // attaches the voiceschanged listener
  return () => {
    listeners.delete(listener);
  };
}

export function hasEnglishVoice(): boolean {
  const synth = getSynth();
  if (!synth) return false;
  refresh(synth);
  return englishVoice !== null;
}

export function isSpeaking(): boolean {
  return speaking;
}

export function speak(text: string, opts?: SpeakOptions): void {
  const synth = getSynth();
  const canSpeak = !!synth && typeof SpeechSynthesisUtterance !== 'undefined' && !!text;
  if (canSpeak) refresh(synth);
  if (!canSpeak || !englishVoice) {
    // No English voice (or no synthesis): speak is a no-op, the reply is shown as text only (REQ-022).
    // onEnd still fires so the hook clears `speaking` and restarts the mic instead of hanging.
    try {
      opts?.onEnd?.();
    } catch {
      /* ignore */
    }
    return;
  }
  const voice = englishVoice;
  const synthesis = synth as SpeechSynthesis;

  let done = false;
  const finish = (): void => {
    if (done) return;
    done = true;
    speaking = false;
    try {
      opts?.onEnd?.();
    } catch {
      /* ignore */
    }
  };

  try {
    const u = new SpeechSynthesisUtterance(text);
    u.lang = 'en-IN';
    u.voice = voice;
    u.onend = finish;
    u.onerror = finish;
    speaking = true;
    synthesis.speak(u);
  } catch {
    finish();
  }
}
