import { useState } from 'react';
import { Label } from './Bilingual';

export interface ResetButtonProps {
  /** Resets the ledger to the preload and the dialogue to idle (hook's resetDemo). */
  onReset(): void;
}

/** "Reset demo data" with an inline Yes/No confirm step (DES-009, REQ-002). */
export function ResetButton({ onReset }: ResetButtonProps) {
  const [confirming, setConfirming] = useState(false);

  if (!confirming) {
    return (
      <button type="button" className="btn btn-secondary btn-reset" onClick={() => setConfirming(true)}>
        <Label en="Reset demo data" />
      </button>
    );
  }
  return (
    <div className="reset-confirm" role="group" aria-label="Confirm reset">
      <Label en="Sure?" />
      <button
        type="button"
        className="btn btn-primary"
        onClick={() => {
          setConfirming(false);
          onReset();
        }}
      >
        <Label en="Yes" />
      </button>
      <button type="button" className="btn btn-secondary" onClick={() => setConfirming(false)}>
        <Label en="No" />
      </button>
    </div>
  );
}

/** Notice shown when stored data was unreadable and the preload was restored. Dismissable. */
export function ResetNotice({ onDismiss }: { onDismiss(): void }) {
  return (
    <div role="status" className="warning reset-notice">
      <Label en="Data was reset" />
      <button type="button" className="btn btn-secondary" onClick={onDismiss} aria-label="Dismiss">
        ✕
      </button>
    </div>
  );
}
