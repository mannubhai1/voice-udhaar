import { useEffect, useRef, useState } from 'react';
import { useVoiceUdhaar } from '../hooks/useVoiceUdhaar';
import type { VoiceUdhaarDeps } from '../hooks/useVoiceUdhaar';
import { ReplyText, Label } from './Bilingual';
import { BalanceView } from './BalanceView';
import { ChoiceButtons } from './ChoiceButtons';
import { ConfirmationCard, SavedTick } from './ConfirmationCard';
import { EntriesList } from './EntriesList';
import { LanguageToggle } from './LanguageToggle';
import { MicButton } from './MicButton';
import { ResetButton, ResetNotice } from './ResetButton';
import { StatusBanner } from './StatusBanner';
import { Transcript } from './Transcript';
import { TryList } from './TryList';
import { TypedInput } from './TypedInput';

const TICK_MS = 2500;
const CLOCK_MS = 60_000;

export interface AppProps {
  /** Test seam: injected recognizer, speaker and storage. */
  deps?: VoiceUdhaarDeps;
}

export default function App({ deps }: AppProps = {}) {
  const app = useVoiceUdhaar(deps);
  const { ledger, dialogueState: state } = app;

  // `now` for display helpers: refreshed whenever records change and once a minute.
  const [now, setNow] = useState<number>(() => Date.now());
  const recordCount = ledger.entries.length + ledger.payments.length;
  const deletedCount =
    ledger.entries.filter((e) => e.status === 'deleted').length +
    ledger.payments.filter((p) => p.status === 'deleted').length;
  useEffect(() => {
    setNow(Date.now());
  }, [recordCount, deletedCount]);
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), CLOCK_MS);
    return () => clearInterval(id);
  }, []);

  // Green tick after a new record is saved (not on first render).
  const [showTick, setShowTick] = useState(false);
  const prevCount = useRef(recordCount);
  useEffect(() => {
    if (recordCount > prevCount.current) {
      setShowTick(true);
      const id = setTimeout(() => setShowTick(false), TICK_MS);
      prevCount.current = recordCount;
      return () => clearTimeout(id);
    }
    prevCount.current = recordCount;
    return undefined;
  }, [recordCount]);

  // Bring a new question (confirmation or choice) into view so it is never missed.
  const decisionRef = useRef<HTMLDivElement>(null);
  const decisionKey =
    state.name === 'confirming'
      ? `confirming:${state.pending.kind}:${'step' in state.pending ? state.pending.step : ''}`
      : state.name === 'disambiguating'
        ? 'disambiguating'
        : '';
  useEffect(() => {
    const el = decisionRef.current;
    if (decisionKey !== '' && el && typeof el.scrollIntoView === 'function') {
      el.scrollIntoView({ block: 'nearest' });
    }
  }, [decisionKey]);
  const waiting: 'yes' | 'choice' | null =
    state.name === 'confirming' ? 'yes' : state.name === 'disambiguating' ? 'choice' : null;

  const [noticeDismissed, setNoticeDismissed] = useState(false);

  let decision = null;
  if (state.name === 'disambiguating') {
    decision = (
      <ChoiceButtons candidates={state.candidates} onChoose={app.choose} onYes={app.yes} onNo={app.no} />
    );
  } else if (state.name === 'confirming') {
    const p = state.pending;
    if (p.kind === 'order' || p.kind === 'payment' || p.kind === 'undo') {
      decision = <ConfirmationCard pending={p} ledger={ledger} onYes={app.yes} onNo={app.no} />;
    } else {
      decision = (
        <ChoiceButtons
          candidates={[]}
          onChoose={app.choose}
          onYes={app.yes}
          onNo={app.no}
          retry={p.kind === 'new_customer' && p.thenResume !== undefined}
        />
      );
    }
  }

  return (
    <main className="app">
      <div className="col-banner">
        <StatusBanner micNotice={app.micNotice} noEnglishVoice={app.noEnglishVoice} />
      </div>
      <header className="app-header">
        <span className="app-logo" aria-hidden="true">
          <svg viewBox="0 0 32 32" width="32" height="32" fill="none">
            <rect x="12" y="4" width="8" height="15" rx="4" fill="currentColor" />
            <path d="M7 15a9 9 0 0 0 18 0M16 24v4" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" />
          </svg>
        </span>
        <div className="app-brand">
          <h1>
            <Label en="Voice Udhaar" />
          </h1>
          <p className="app-subtitle">Speak or type, and your ledger keeps itself</p>
        </div>
      </header>
      <div className="col-main">
      <TypedInput onSubmit={app.submitText} waiting={waiting} />
      <Transcript interim={app.interimTranscript} final={app.finalTranscript} />
      {app.resetNotice && !noticeDismissed && <ResetNotice onDismiss={() => setNoticeDismissed(true)} />}
      {app.saveWarning && (
        <div role="alert" className="warning">
          {app.saveWarning}
        </div>
      )}
      {app.fallbackMode && !app.micNotice && (
        <div role="status" className="warning">
          <Label en="Mic unavailable, please type below" />
        </div>
      )}
      {app.micError && (
        <div role="alert" className="warning">
          {app.micError}
        </div>
      )}
      <div ref={decisionRef}>{decision}</div>
      {showTick && <SavedTick />}
      <section className="reply" aria-live="polite">
        {app.lastReply ? (
          <ReplyText text={app.lastReply.text} />
        ) : (
          <ReplyText text="Speak or type, for example: 2 shikanji for Aman" />
        )}
      </section>
      {app.records && (
        <BalanceView customers={ledger.customers} customerId={app.records.customerId} records={app.records.records} />
      )}
      </div>
      <aside className="col-side">
        <EntriesList now={now} customers={ledger.customers} entries={ledger.entries} payments={ledger.payments} />
      </aside>
      <div className="col-try">
        <TryList onSubmit={app.submitText} />
      </div>
      <MicButton listening={state.name === 'listening'} disabled={app.speaking} onTap={app.micTap}>
        <LanguageToggle value={app.speechLang} onChange={app.setSpeechLang} />
      </MicButton>
      <div className="col-reset">
        <ResetButton onReset={app.resetDemo} />
      </div>
    </main>
  );
}
