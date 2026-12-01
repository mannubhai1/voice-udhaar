// DES-016 App hook and effect runner (REQ-005, REQ-012, REQ-020, REQ-021).
// Impure shell: owns the ledger, dialogue state and speech wiring. The pure parser and
// transition function do the thinking; this hook only feeds them and runs their effects.
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { renderReply } from '../lang/replies';
import type { RenderedReply } from '../lang/replies';
import { addCustomer, addMenuItem, commitOrder, commitPayment, softDelete } from '../ledger/operations';
import type { LedgerRecord } from '../ledger/balance';
import type { Ledger } from '../ledger/types';
import { transition } from '../dialogue/transition';
import type { DialogueEvent, DialogueState, Effect, MachineContext } from '../dialogue/types';
import type { Intent } from '../parser/types';
import { parse, resolveCandidateName } from '../parser/parse';
import { detectCapabilities } from '../speech/capabilities';
import { createRecognizer } from '../speech/recognizer';
import type { Recognizer, RecognizerError, RecognizerLang } from '../speech/recognizer';
import { hasEnglishVoice as defaultHasEnglishVoice, speak as defaultSpeak, subscribeEnglishVoice } from '../speech/speaker';
import type { SpeakOptions } from '../speech/speaker';
import { load as defaultLoad, resetToPreload, save as defaultSave } from '../storage/ledgerStore';
import type { LoadResult, SaveResult } from '../storage/ledgerStore';

/** Speech output the hook needs. The default is the speaker wrapper. */
export interface SpeakerLike {
  speak(text: string, opts?: SpeakOptions): void;
  /** Optional. When absent the hook assumes a voice exists (no "no English voice" notice). */
  hasEnglishVoice?(): boolean;
  /** Optional. Notifies when the voice list changes; returns an unsubscribe function. */
  subscribe?(listener: () => void): () => void;
}

/** Storage the hook needs. The default is the localStorage wrapper. */
export interface StorageLike {
  load(): LoadResult;
  save(ledger: Ledger): SaveResult;
  reset(): Ledger;
}

export interface VoiceUdhaarDeps {
  recognizer?: Recognizer;
  speaker?: SpeakerLike;
  storage?: StorageLike;
}

/** Why the mic is unavailable and the app is in Fallback_Mode (REQ-005, REQ-023). */
export type MicNotice = 'unsupported' | 'permission-denied' | 'insecure-context';

/** localStorage key for the mic language choice. Separate from the ledger key on purpose. */
export const SPEECH_LANG_KEY = 'voice-udhaar:speech-lang';
/** Hinglish (hi-IN) is the default: it still recognises English words and its Devanagari output is parsed. */
export const DEFAULT_SPEECH_LANG: RecognizerLang = 'hi-IN';

const MIC_ERROR_TEXT: Partial<Record<RecognizerError, string>> = {
  network: 'Speech recognition needs an internet connection. Check it and try again, or type below.',
  'audio-capture': 'No microphone was found. Check your mic, or type below.',
  'language-not-supported': 'This language is not supported by your browser. Try the other language option.',
  'start-failed': 'The mic could not start. Tap the mic to try again.',
  unknown: 'Speech recognition failed. Tap the mic to try again.',
};

function readSpeechLang(): RecognizerLang {
  try {
    const v = window.localStorage.getItem(SPEECH_LANG_KEY);
    return v === 'en-IN' || v === 'hi-IN' ? v : DEFAULT_SPEECH_LANG;
  } catch {
    return DEFAULT_SPEECH_LANG;
  }
}

export interface ShownRecords {
  customerId: string;
  records: LedgerRecord[];
}

export interface VoiceUdhaar {
  ledger: Ledger;
  dialogueState: DialogueState;
  speaking: boolean;
  fallbackMode: boolean;
  micNotice: MicNotice | null;
  /** True when speech output has no English voice; replies are then text only. Reactive to `voiceschanged`. */
  noEnglishVoice: boolean;
  interimTranscript: string;
  finalTranscript: string;
  lastReply: RenderedReply | null;
  records: ShownRecords | null;
  resetNotice: boolean;
  saveWarning: string | null;
  /** Language the mic listens in: 'en-IN' (English) or 'hi-IN' (Hinglish). */
  speechLang: RecognizerLang;
  /** Short English message when the recognizer reported an error (other than denied/unsupported). */
  micError: string | null;
  setSpeechLang(lang: RecognizerLang): void;
  micTap(): void;
  submitText(text: string): void;
  yes(): void;
  no(): void;
  choose(customerId: string): void;
  resetDemo(): void;
}

const IDLE: DialogueState = { name: 'idle' };

const defaultStorage: StorageLike = { load: defaultLoad, save: defaultSave, reset: resetToPreload };
const defaultSpeaker: SpeakerLike = {
  speak: defaultSpeak,
  hasEnglishVoice: defaultHasEnglishVoice,
  subscribe: subscribeEnglishVoice,
};

/** Short Web Audio beep, no asset. Never throws. */
function chime(): void {
  try {
    const w = window as unknown as {
      AudioContext?: typeof AudioContext;
      webkitAudioContext?: typeof AudioContext;
    };
    const Ctor = w.AudioContext ?? w.webkitAudioContext;
    if (!Ctor) return;
    const ctx = new Ctor();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = 'sine';
    osc.frequency.value = 880;
    gain.gain.value = 0.15;
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.onended = () => {
      try {
        void ctx.close();
      } catch {
        /* ignore */
      }
    };
    osc.start();
    osc.stop(ctx.currentTime + 0.15);
  } catch {
    /* a missing or blocked audio device must never affect the flow */
  }
}

export function useVoiceUdhaar(deps: VoiceUdhaarDeps = {}): VoiceUdhaar {
  const storage = deps.storage ?? defaultStorage;
  const speaker = deps.speaker ?? defaultSpeaker;
  const recognizerRef = useRef<Recognizer | null>(null);
  if (recognizerRef.current === null) recognizerRef.current = deps.recognizer ?? createRecognizer();
  const recognizer = recognizerRef.current;

  const initial = useMemo(() => storage.load(), []); // eslint-disable-line react-hooks/exhaustive-deps
  const [ledger, setLedger] = useState<Ledger>(initial.ledger);
  const [resetNotice, setResetNotice] = useState(initial.resetNotice);
  const [dialogueState, setDialogueState] = useState<DialogueState>(IDLE);
  const [speaking, setSpeaking] = useState(false);
  // Insecure non-localhost origins cannot use the mic at all; say so and fall back to typing.
  const insecure = useMemo(() => !detectCapabilities().secureContext, []);
  const [micNotice, setMicNotice] = useState<MicNotice | null>(
    insecure ? 'insecure-context' : !recognizer.supported ? 'unsupported' : null,
  );
  const [fallbackMode, setFallbackMode] = useState(!recognizer.supported || insecure);
  const readNoEnglishVoice = (): boolean => {
    try {
      return speaker.hasEnglishVoice ? !speaker.hasEnglishVoice() : false;
    } catch {
      return true;
    }
  };
  const [noEnglishVoice, setNoEnglishVoice] = useState<boolean>(readNoEnglishVoice);
  useEffect(() => {
    setNoEnglishVoice(readNoEnglishVoice());
    if (!speaker.subscribe) return undefined;
    return speaker.subscribe(() => setNoEnglishVoice(readNoEnglishVoice()));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [speaker]);
  const [interimTranscript, setInterim] = useState('');
  const [finalTranscript, setFinal] = useState('');
  const [lastReply, setLastReply] = useState<RenderedReply | null>(null);
  const [records, setRecords] = useState<ShownRecords | null>(null);
  const [saveWarning, setSaveWarning] = useState<string | null>(null);
  const [micError, setMicError] = useState<string | null>(null);
  const [speechLang, setSpeechLangState] = useState<RecognizerLang>(readSpeechLang);
  const speechLangRef = useRef<RecognizerLang>(speechLang);
  const setSpeechLang = useCallback((lang: RecognizerLang): void => {
    speechLangRef.current = lang;
    setSpeechLangState(lang);
    try {
      window.localStorage.setItem(SPEECH_LANG_KEY, lang);
    } catch {
      /* storage unavailable: the choice lasts for this session only */
    }
  }, []);

  // Refs hold the latest values so recognizer/speaker callbacks never see stale state.
  const ledgerRef = useRef(ledger);
  const stateRef = useRef<DialogueState>(IDLE);
  const speakingRef = useRef(false);
  const voiceSessionRef = useRef(false);
  const dispatchRef = useRef<(event: DialogueEvent, now: number) => void>(() => undefined);

  const setSpeakingBoth = (v: boolean): void => {
    speakingRef.current = v;
    setSpeaking(v);
  };

  const startMic = (): void => {
    setMicError(null);
    recognizer.start(speechLangRef.current);
  };

  const say = (reply: RenderedReply): void => {
    setLastReply(reply);
    // Never listen while speaking (REQ-020.6): stop first, restart after the utterance.
    setSpeakingBoth(true);
    recognizer.stop();
    speaker.speak(reply.spoken, {
      onEnd: () => {
        setSpeakingBoth(false);
        const s = stateRef.current.name;
        if (voiceSessionRef.current && s !== 'idle') startMic();
        else voiceSessionRef.current = false;
      },
    });
  };

  const runEffects = (effects: Effect[], now: number): void => {
    for (const effect of effects) {
      switch (effect.type) {
        case 'speak': {
          say(renderReply(effect.replyKey, effect.params as never));
          break;
        }
        case 'show':
          setLastReply(renderReply(effect.replyKey, effect.params as never));
          break;
        case 'showRecords':
          setRecords({ customerId: effect.customerId, records: effect.records });
          break;
        case 'commit': {
          // Reached only from the YES transition (REQ-012.5).
          let resume: Intent | null = null;
          try {
            const a = effect.action;
            let next = ledgerRef.current;
            if (a.kind === 'order' && a.step === 'final') next = commitOrder(next, a.order, now);
            else if (a.kind === 'payment') next = commitPayment(next, a.payment, now);
            else if (a.kind === 'new_customer') {
              next = addCustomer(next, a.name, now, a.synonyms);
              const added = next.customers[next.customers.length - 1];
              const orig = a.thenResume;
              if (orig && (orig.kind === 'add_order' || orig.kind === 'payment' || orig.kind === 'balance_query')) {
                resume = { ...orig, customer: { status: 'resolved', customerId: added.id } };
              }
            }
            else if (a.kind === 'add_menu_item') next = addMenuItem(next, { name: a.name, price: a.price, synonyms: a.synonyms }, now);
            else if (a.kind === 'undo') next = softDelete(next, a.target, now);
            else break;
            ledgerRef.current = next;
            setLedger(next);
            const result = storage.save(next);
            setSaveWarning(result.ok ? null : result.warning);
            // A resumed order speaks its own read-back next; everything else confirms the save.
            if (!resume) say(renderReply('saved'));
          } catch {
            /* stale draft: leave the ledger untouched */
          }
          // REQ-011: continue the original intent against the newly added customer.
          if (resume) dispatchRef.current({ type: 'INTENT', intent: resume }, now);
          break;
        }
        case 'chime':
          chime();
          break;
        case 'redispatch':
          parseAndDispatch(effect.text, now);
          break;
        case 'startListening':
          voiceSessionRef.current = true;
          startMic();
          break;
        case 'stopListening':
          voiceSessionRef.current = false;
          recognizer.stop();
          break;
        default: {
          const _exhaustive: never = effect;
          void _exhaustive;
        }
      }
    }
  };

  const dispatch = (event: DialogueEvent, now: number): void => {
    const l = ledgerRef.current;
    const ctx: MachineContext = {
      customers: l.customers,
      menu: l.menu,
      entries: l.entries,
      payments: l.payments,
      now,
      speaking: speakingRef.current,
    };
    const result = transition(stateRef.current, event, ctx);
    stateRef.current = result.state;
    setDialogueState(result.state);
    runEffects(result.effects, now);
  };
  dispatchRef.current = dispatch;

  /** Parse raw text with the current context, then feed the intent to the machine. */
  const parseAndDispatch = (text: string, now: number): void => {
    const l = ledgerRef.current;
    const intent = parse(text, {
      menu: l.menu,
      customers: l.customers,
      entries: l.entries,
      payments: l.payments,
      now,
      dialogueState: stateRef.current.name,
    });
    const st = stateRef.current;
    if (st.name === 'disambiguating' && intent.kind !== 'confirm_yes' && intent.kind !== 'confirm_no') {
      // REQ-018: a spoken or typed candidate name picks that customer.
      const id = resolveCandidateName(text, st.candidates);
      if (id) {
        dispatch({ type: 'CHOOSE', customerId: id }, now);
        return;
      }
    }
    dispatch({ type: 'INTENT', intent }, now);
  };

  /**
   * Voice text. While idle/listening the machine sees the confidence first (low confidence asks
   * "Maine suna ... Sahi hai?"; otherwise it asks us to parse). While a question is open the text is
   * parsed directly so "haan"/"nahi" keep working.
   */
  const handleText = (text: string, confidence: number | undefined, now: number): void => {
    const name = stateRef.current.name;
    if (name === 'idle' || name === 'listening') {
      dispatch({ type: 'FINAL_TRANSCRIPT', text, confidence }, now);
    } else {
      parseAndDispatch(text, now);
    }
  };

  useEffect(() => {
    recognizer.on({
      interim: (t) => setInterim(t),
      final: (t, confidence) => {
        setInterim('');
        if (speakingRef.current) return; // REQ-020.6
        setFinal(t);
        handleText(t, confidence, Date.now());
      },
      error: (kind: RecognizerError) => {
        if (kind === 'no-speech') {
          voiceSessionRef.current = false;
          dispatchRef.current({ type: 'SILENCE_TIMEOUT' }, Date.now());
        } else if (kind === 'permission-denied' || kind === 'unsupported') {
          voiceSessionRef.current = false;
          setFallbackMode(true);
          setMicNotice((prev) => prev ?? kind);
          dispatchRef.current({ type: 'MIC_STOP' }, Date.now());
        } else {
          voiceSessionRef.current = false;
          setMicError(MIC_ERROR_TEXT[kind] ?? MIC_ERROR_TEXT.unknown!);
          dispatchRef.current({ type: 'MIC_STOP' }, Date.now());
        }
      },
      silence: () => {
        // Silence ends the voice session: the mic is never restarted automatically after it.
        const wasListening = stateRef.current.name === 'listening';
        voiceSessionRef.current = false;
        if (wasListening) dispatchRef.current({ type: 'SILENCE_TIMEOUT' }, Date.now());
        else if (stateRef.current.name !== 'idle') setLastReply(renderReply('silence'));
      },
      end: () => {
        setInterim('');
        // Final text with no reply (still listening): keep the mic open during a voice session.
        if (voiceSessionRef.current && stateRef.current.name === 'listening' && !speakingRef.current) startMic();
      },
    });
    return () => {
      recognizer.on({});
      recognizer.stop();
    };
    // handlers read refs only; recognizer is stable for the hook's lifetime
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recognizer]);

  const micTap = useCallback((): void => {
    if (!recognizer.supported || insecure) {
      setFallbackMode(true);
      setMicNotice((prev) => prev ?? (insecure ? 'insecure-context' : 'unsupported'));
      return;
    }
    if (speakingRef.current) return;
    dispatchRef.current({ type: 'MIC_TAP' }, Date.now());
  }, [recognizer, insecure]);

  const submitText = useCallback((text: string): void => {
    const t = text.trim();
    if (!t) return;
    setFinal(t);
    parseAndDispatch(t, Date.now());
    // parseAndDispatch reads only refs and stable setters
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const yes = useCallback((): void => dispatchRef.current({ type: 'YES' }, Date.now()), []);
  const no = useCallback((): void => dispatchRef.current({ type: 'NO' }, Date.now()), []);
  const choose = useCallback(
    (customerId: string): void => dispatchRef.current({ type: 'CHOOSE', customerId }, Date.now()),
    [],
  );

  const resetDemo = useCallback((): void => {
    voiceSessionRef.current = false;
    recognizer.stop();
    const fresh = storage.reset();
    ledgerRef.current = fresh;
    stateRef.current = IDLE;
    setLedger(fresh);
    setDialogueState(IDLE);
    setSpeakingBoth(false);
    setRecords(null);
    setLastReply(null);
    setInterim('');
    setFinal('');
    setResetNotice(false);
    setSaveWarning(null);
    // setSpeakingBoth only touches a ref and a stable setter
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [recognizer, storage]);

  return {
    ledger,
    dialogueState,
    speaking,
    fallbackMode,
    micNotice,
    noEnglishVoice,
    interimTranscript,
    finalTranscript,
    lastReply,
    records,
    resetNotice,
    saveWarning,
    speechLang,
    micError,
    setSpeechLang,
    micTap,
    submitText,
    yes,
    no,
    choose,
    resetDemo,
  };
}
