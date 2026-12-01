import type { LedgerRecord } from '../ledger/balance';
import type { Customer } from '../ledger/types';
import { formatTime, Label } from './Bilingual';

export interface BalanceViewProps {
  customers: Customer[];
  customerId: string;
  /** Newest first, as produced by the showRecords effect (REQ-013.2). */
  records: LedgerRecord[];
}

/** Last records of the customer whose balance was asked, including payments and deleted ones. */
export function BalanceView({ customers, customerId, records }: BalanceViewProps) {
  const name = customers.find((c) => c.id === customerId)?.name ?? customerId;
  return (
    <section className="balance-view" aria-label="Recent records">
      <Label en="Recent records" className="section-label" />
      <strong>{name}</strong>
      {records.length === 0 ? (
        <p className="empty">
          <Label en="No records" />
        </p>
      ) : (
        <ul className="entries-list">
          {records.map((r) => {
            const deleted = r.record.status === 'deleted';
            return (
              <li key={`${r.kind}-${r.record.id}`} className={`entry-row${deleted ? ' entry-deleted' : ''}`}>
                <div className="entry-main">
                  <span className="entry-time">{formatTime(r.record.timestamp)}</span>
                </div>
                <div className="entry-detail">
                  {r.kind === 'entry' ? (
                    <span>{r.record.items.map((l) => `${l.quantity} × ${l.name}`).join(', ')}</span>
                  ) : (
                    <Label en="Payment" />
                  )}
                </div>
                <div className={`entry-amount ${r.kind === 'entry' ? 'entry-credit' : 'entry-payment'}`}>
                  {r.kind === 'entry' ? '+' : '−'}₹{r.record.amount}
                </div>
                <div className={`entry-status badge ${deleted ? 'badge-deleted' : 'badge-saved'}`}>
                  {deleted ? <Label en="deleted" /> : <Label en="saved" />}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
