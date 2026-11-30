import type { Customer } from '../ledger/types';
import { Label } from './Bilingual';

export interface ChoiceButtonsProps {
  /** Candidates to pick from (disambiguation). Empty means a plain Yes/No question. */
  candidates: Customer[];
  onChoose(customerId: string): void;
  onYes(): void;
  onNo(): void;
  /** Unknown-customer prompt: the second button reads "Try again" instead of "No". */
  retry?: boolean;
}

/** Large candidate buttons for disambiguation; Yes/No for new customer and low confidence. */
export function ChoiceButtons({ candidates, onChoose, onYes, onNo, retry }: ChoiceButtonsProps) {
  if (candidates.length > 0) {
    return (
      <section className="choices" aria-label="Choose customer">
        <Label en="Which customer?" className="section-label" />
        <div className="choice-list">
          {candidates.map((c) => (
            <button key={c.id} type="button" className="btn btn-choice" onClick={() => onChoose(c.id)}>
              {c.name}
            </button>
          ))}
        </div>
      </section>
    );
  }
  return (
    <section className="choices" aria-label="Yes or no">
      <div className="choice-list">
        <button type="button" className="btn btn-primary btn-choice" onClick={onYes}>
          <Label en="Yes" />
        </button>
        <button type="button" className="btn btn-secondary btn-choice" onClick={onNo}>
          {retry ? <Label en="Try again" /> : <Label en="No" />}
        </button>
      </div>
    </section>
  );
}
