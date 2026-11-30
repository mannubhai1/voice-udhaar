// DES-011: Recognizer wrapper (REQ-005, REQ-020, REQ-023).
// Thin, impure shell over the Web Speech API. It maps raw engine errors to
// RecognizerError and reports them. Only language fallback retries (REQ-023, task 12.1).
// Silence (REQ-020): the no-speech timer is armed when the engine reports the mic is capturing
// (`onaudiostart`; `onstart` on engines without it), so the permission prompt and audio start-up are not
// counted. It is cleared by `onspeechstart`, `onsoundstart` and any result. On expiry, an engine
// `no-speech` error, or an engine end with nothing heard, `silence` is emitted ONCE per session and the
// mic is not restarted by this wrapper. The wrapper stays reusable: the next `start` works.
// Language retry (REQ-023): a `start-failed` or `language-not-supported` failure is retried ONCE with the
// other language (en-IN <-> hi-IN); a failure of that retry is surfaced.

/** Silence allowed after the mic is capturing before a silence event is emitted (REQ-020.1). */
export const SILENCE_TIMEOUT_MS = 8000;

export type RecognizerLang = 'hi-IN' | 'en-IN';

export type RecognizerError =
  | 'unsupported' // no SpeechRecognition constructor
  | 'permission-denied' // not-allowed, service-not-allowed
  | 'language-not-supported'
  | 'no-speech'
  | 'start-failed' // constructing or calling start() threw
  | 'network'
  | 'audio-capture'
  | 'unknown'; // anything else (aborted is swallowed, see below)

export interface RecognizerHandlers {
  interim(text: string): void;
  final(text: string, confidence?: number): void;
  error(kind: RecognizerError): void;
  /** No speech heard for SILENCE_TIMEOUT_MS, or the engine reported `no-speech`. */
  silence(): void;
  end(): void;
}

export interface Recognizer {
  supported: boolean;
  start(lang?: RecognizerLang): void;
  stop(): void;
  on(handlers: Partial<RecognizerHandlers>): void;
}

// Minimal structural types so we do not depend on DOM lib typings for the prefixed API.
interface SRAlternative {
  transcript: string;
  confidence: number;
}
interface SRResult {
  isFinal: boolean;
  length: number;
  [index: number]: SRAlternative;
}
interface SRResultList {
  length: number;
  [index: number]: SRResult;
}
interface SREvent {
  resultIndex: number;
  results: SRResultList;
}
interface SRErrorEvent {
  error: string;
}
interface SRInstance {
  lang: string;
  interimResults: boolean;
  continuous: boolean;
  maxAlternatives: number;
  onresult: ((e: SREvent) => void) | null;
  onerror: ((e: SRErrorEvent) => void) | null;
  onend: (() => void) | null;
  onstart?: (() => void) | null;
  onaudiostart?: (() => void) | null;
  onspeechstart?: (() => void) | null;
  onsoundstart?: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}
type SRConstructor = new () => SRInstance;

function getConstructor(win: unknown): SRConstructor | undefined {
  const w = win as { SpeechRecognition?: SRConstructor; webkitSpeechRecognition?: SRConstructor } | undefined;
  if (!w) return undefined;
  return w.SpeechRecognition ?? w.webkitSpeechRecognition;
}

export function mapEngineError(code: string): RecognizerError | null {
  switch (code) {
    case 'not-allowed':
    case 'service-not-allowed':
      return 'permission-denied';
    case 'language-not-supported':
      return 'language-not-supported';
    case 'no-speech':
      return 'no-speech';
    case 'network':
      return 'network';
    case 'audio-capture':
      return 'audio-capture';
    case 'aborted':
      return null; // caused by our own stop/abort; not an error
    default:
      return 'unknown';
  }
}

export function createRecognizer(win: unknown = typeof window !== 'undefined' ? window : undefined): Recognizer {
  const Ctor = getConstructor(win);
  let handlers: Partial<RecognizerHandlers> = {};
  let active: SRInstance | null = null;
  let silenceTimer: ReturnType<typeof setTimeout> | null = null;
  // Per-session flags (reset in begin).
  let heard = false; // any speech, sound or result seen
  let silenceEmitted = false; // silence is emitted at most once per session
  let stoppedByCaller = false; // stop() was called, so an empty end is not silence

  const clearSilence = (): void => {
    if (silenceTimer !== null) {
      clearTimeout(silenceTimer);
      silenceTimer = null;
    }
  };

  const emitSilence = (): void => {
    if (silenceEmitted) return;
    silenceEmitted = true;
    try {
      handlers.silence?.();
    } catch {
      /* handler failures must not break the wrapper */
    }
  };

  const emitError = (kind: RecognizerError): void => {
    try {
      handlers.error?.(kind);
    } catch {
      /* handler failures must not break the wrapper */
    }
  };

  const detach = (inst: SRInstance): void => {
    inst.onresult = null;
    inst.onerror = null;
    inst.onend = null;
    inst.onstart = null;
    inst.onaudiostart = null;
    inst.onspeechstart = null;
    inst.onsoundstart = null;
  };

  return {
    supported: Ctor !== undefined,

    on(h) {
      handlers = { ...h };
    },

    start(lang: RecognizerLang = 'en-IN') {
      begin(lang, true);
    },

    stop() {
      clearSilence();
      const inst = active;
      if (!inst) return;
      stoppedByCaller = true;
      try {
        inst.stop(); // onend fires afterwards and emits `end`
      } catch {
        active = null;
        detach(inst);
        handlers.end?.();
      }
    },
  };

  function begin(lang: RecognizerLang, canRetry: boolean): void {
    {
      /** Retry once with the other language when a start fails; otherwise surface the error. */
      const fail = (kind: RecognizerError): void => {
        if (canRetry && (kind === 'start-failed' || kind === 'language-not-supported')) {
          begin(lang === 'en-IN' ? 'hi-IN' : 'en-IN', false);
          return;
        }
        emitError(kind);
      };
      if (!Ctor) {
        emitError('unsupported');
        return;
      }
      heard = false;
      silenceEmitted = false;
      stoppedByCaller = false;
      // Drop any previous session so its late events cannot leak into this one.
      clearSilence();
      if (active) {
        const prev = active;
        active = null;
        detach(prev);
        try {
          prev.abort();
        } catch {
          /* ignore */
        }
      }
      let inst: SRInstance;
      try {
        inst = new Ctor();
        inst.lang = lang;
        inst.interimResults = true;
        inst.continuous = false;
        inst.maxAlternatives = 1;
      } catch {
        fail('start-failed');
        return;
      }

      const hasAudioStart = 'onaudiostart' in inst;
      const armSilence = (): void => {
        clearSilence();
        silenceTimer = setTimeout(() => {
          silenceTimer = null;
          if (active !== inst || heard) return;
          emitSilence();
          try {
            inst.stop();
          } catch {
            /* ignore: the engine already ended */
          }
        }, SILENCE_TIMEOUT_MS);
      };
      const markHeard = (): void => {
        if (active !== inst) return;
        heard = true;
        clearSilence();
      };
      inst.onaudiostart = () => {
        if (active === inst && !heard) armSilence();
      };
      inst.onstart = () => {
        // Engines without onaudiostart: onstart is the best available "mic is on" signal.
        if (active === inst && !hasAudioStart && !heard) armSilence();
      };
      inst.onspeechstart = markHeard;
      inst.onsoundstart = markHeard;
      inst.onresult = (e) => {
        if (active !== inst) return;
        markHeard();
        for (let i = e.resultIndex; i < e.results.length; i++) {
          const res = e.results[i];
          const alt = res[0];
          if (!alt) continue;
          if (res.isFinal) {
            // Confidence is passed through untouched; meetsThreshold interprets it.
            handlers.final?.(alt.transcript, alt.confidence);
          } else {
            handlers.interim?.(alt.transcript);
          }
        }
      };
      inst.onerror = (e) => {
        if (active !== inst) return;
        clearSilence();
        if (e.error === 'no-speech') {
          emitSilence();
          return;
        }
        const kind = mapEngineError(e.error);
        // The error is already reported; the engine end that follows is not "silence".
        silenceEmitted = true;
        if (kind) fail(kind);
      };
      inst.onend = () => {
        if (active !== inst) return;
        clearSilence();
        active = null;
        // The engine ended on its own with nothing heard: report silence once (never after a caller stop).
        if (!heard && !stoppedByCaller) emitSilence();
        handlers.end?.();
      };

      active = inst;
      try {
        inst.start();
      } catch {
        clearSilence();
        active = null;
        detach(inst);
        fail('start-failed');
      }
    }
  }
}
