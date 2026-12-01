import type { ReactNode } from 'react';
import { Label } from './Bilingual';

export interface MicButtonProps {
  listening: boolean;
  disabled?: boolean;
  onTap(): void;
  /** Optional extra controls shown above the mic (the language toggle). */
  children?: ReactNode;
}

/** At least 96x96 px (see --mic-size); pulses while listening; a second tap stops (REQ-005.3, 005.6). */
export function MicButton({ listening, disabled, onTap, children }: MicButtonProps) {
  return (
    <div className="mic-area">
      {children}
      <button
        type="button"
        className={`mic-button${listening ? ' mic-listening' : ''}`}
        aria-pressed={listening}
        aria-label={listening ? 'Stop listening' : 'Start listening'}
        disabled={disabled}
        onClick={onTap}
      >
        <span aria-hidden="true">🎤</span>
      </button>
      {listening ? (
        <div className="mic-status" role="status">
          <Label en="Listening…" />
        </div>
      ) : (
        <div className="mic-status mic-status-idle">
          <Label en="Tap to speak" />
        </div>
      )}
    </div>
  );
}
