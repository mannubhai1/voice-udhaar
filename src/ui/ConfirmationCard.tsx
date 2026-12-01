import { balance, orderAmount } from '../ledger/balance';
import type { Ledger } from '../ledger/types';
import type { PendingAction } from '../dialogue/types';
import { Label } from './Bilingual';

export interface ConfirmationCardProps {
  pending: Extract<PendingAction, { kind: 'order' | 'payment' | 'undo' }>;
  ledger: Ledger;
  onYes(): void;
  onNo(): void;
}

interface CardData {
  title: { en: string };
  customer: string;
  items: string[];
  amount: number;
  newBalance: number;
}

function cardData(pending: ConfirmationCardProps['pending'], ledger: Ledger): CardData | null {
  const nameOf = (id: string): string => ledger.customers.find((c) => c.id === id)?.name ?? id;
  if (pending.kind === 'order') {
    const lines = pending.order.lines.map((l) => {
      const m = ledger.menu.find((x) => x.id === l.menuItemId);
      return { quantity: l.quantity, name: m?.name ?? l.menuItemId, unitPrice: m?.price ?? 0 };
    });
    const amount = orderAmount(lines);
    return {
      title: { en: 'New order' },
      customer: nameOf(pending.order.customerId),
      items: lines.map((l) => `${l.quantity} × ${l.name}`),
      amount,
      newBalance: balance(pending.order.customerId, ledger.entries, ledger.payments) + amount,
    };
  }
  if (pending.kind === 'payment') {
    const id = pending.payment.customerId;
    return {
      title: { en: 'Payment' },
      customer: nameOf(id),
      items: [],
      amount: pending.payment.amount,
      newBalance: balance(id, ledger.entries, ledger.payments) - pending.payment.amount,
    };
  }
  if (pending.target.kind === 'entry') {
    const e = ledger.entries.find((x) => x.id === pending.target.id);
    if (!e) return null;
    return {
      title: { en: 'Remove entry' },
      customer: nameOf(e.customerId),
      items: e.items.map((l) => `${l.quantity} × ${l.name}`),
      amount: e.amount,
      newBalance: balance(e.customerId, ledger.entries, ledger.payments) - e.amount,
    };
  }
  const p = ledger.payments.find((x) => x.id === pending.target.id);
  if (!p) return null;
  return {
    title: { en: 'Remove payment' },
    customer: nameOf(p.customerId),
    items: [],
    amount: p.amount,
    newBalance: balance(p.customerId, ledger.entries, ledger.payments) + p.amount,
  };
}

/** Read-back before saving (REQ-012). Buttons: "Yes" and "No". */
export function ConfirmationCard({ pending, ledger, onYes, onNo }: ConfirmationCardProps) {
  const data = cardData(pending, ledger);
  if (!data) return null;
  return (
    <section className="confirmation-card" aria-label="Confirmation">
      <Label en={data.title.en} className="section-label" />
      <dl className="card-fields">
        <div>
          <dt><Label en="Customer" /></dt>
          <dd>{data.customer}</dd>
        </div>
        {data.items.length > 0 && (
          <div>
            <dt><Label en="Items" /></dt>
            <dd>
              <ul className="card-items">
                {data.items.map((i) => (
                  <li key={i}>{i}</li>
                ))}
              </ul>
            </dd>
          </div>
        )}
        <div className="card-amount">
          <dt><Label en="Amount" /></dt>
          <dd>₹{data.amount}</dd>
        </div>
        <div className="card-balance">
          <dt><Label en="New balance" /></dt>
          <dd>₹{data.newBalance}</dd>
        </div>
      </dl>
      <p className="card-hint">
        <Label en="Tap Yes to save" />
      </p>
      <div className="card-actions">
        <button type="button" className="btn btn-primary btn-choice" onClick={onYes}>
          <Label en="Yes" />
        </button>
        <button type="button" className="btn btn-secondary btn-choice" onClick={onNo}>
          <Label en="No" />
        </button>
      </div>
    </section>
  );
}

/** Green tick shown after a record is saved. */
export function SavedTick() {
  return (
    <div className="saved-tick" role="status">
      <span className="tick" aria-hidden="true">✔</span>
      <Label en="Saved" />
    </div>
  );
}
