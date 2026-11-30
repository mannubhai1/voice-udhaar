// DES-011/DES-013: Browser capability detection (REQ-005, REQ-023). Pure read of `win`; never throws.

export interface Capabilities {
  /** A (webkit)SpeechRecognition constructor exists. */
  recognitionSupported: boolean;
  /** Secure context, or a localhost / 127.0.0.1 origin (the microphone needs one of these). */
  secureContext: boolean;
  /** At least one speech synthesis voice whose lang starts with `en`. */
  hasEnglishVoice: boolean;
}

interface CapWindow {
  SpeechRecognition?: unknown;
  webkitSpeechRecognition?: unknown;
  isSecureContext?: boolean;
  location?: { hostname?: string };
  speechSynthesis?: { getVoices?: () => ArrayLike<{ lang?: string }> };
}

const LOCAL_HOSTS = new Set(['localhost', '127.0.0.1', '[::1]', '::1']);

export function detectCapabilities(win: unknown = typeof window !== 'undefined' ? window : undefined): Capabilities {
  const w = (win ?? {}) as CapWindow;

  const recognitionSupported = Boolean(w.SpeechRecognition ?? w.webkitSpeechRecognition);

  let secureContext = false;
  try {
    const host = (w.location?.hostname ?? '').toLowerCase();
    secureContext = w.isSecureContext === true || LOCAL_HOSTS.has(host);
  } catch {
    secureContext = false;
  }

  let hasEnglishVoice = false;
  try {
    const voices = w.speechSynthesis?.getVoices?.();
    if (voices) {
      for (let i = 0; i < voices.length; i++) {
        const lang = voices[i]?.lang;
        if (typeof lang === 'string' && lang.toLowerCase().startsWith('en')) {
          hasEnglishVoice = true;
          break;
        }
      }
    }
  } catch {
    hasEnglishVoice = false;
  }

  return { recognitionSupported, secureContext, hasEnglishVoice };
}
