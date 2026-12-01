import { todayRecords } from '../ledger/balance';
import type { LedgerRecord } from '../ledger/balance';
import type { Customer, Entry, Payment } from '../ledger/types';
import { formatTime, Label } from './Bilingual';

export interface EntriesListProps {
  /** Epoch ms, supplied by the parent (no clock read here). */
  now: number;
  customers: Customer[];
  entries: Entry[];
  payments: Payment[];
}

/** Customer balance after `target`, counting active records up to and including it by time. */
function runningBalance(target: LedgerRecord, entries: Entry[], payments: Payment[]): number {
  const customerId = target.record.customerId;
  const ts = target.record.timestamp;
  const owed = entries
    .filter((e) => e.customerId === customerId && e.status === 'active' && e.timestamp <= ts)
    .reduce((s, e) => s + e.amount, 0);
  const paid = payments
    .filter((p) => p.customerId === customerId && p.status === 'active' && p.timestamp <= ts)
    .reduce((s, p) => s + p.amount, 0);
  return owed - paid;
}

/** Today's entries and payments, oldest first (REQ-024). Re-renders from state, no reload. */
export function EntriesList({ now, customers, entries, payments }: EntriesListProps) {
  const rows = todayRecords(now, entries, payments);
  const nameOf = (id: string): string => customers.find((c) => c.id === id)?.name ?? id;
  return (
    <section className="entries" aria-label="Today's records">
      <Label en="Today's records" className="section-label" />
      {rows.length === 0 ? (
        <p className="empty">
          <Label en="No records today" />
        </p>
      ) : (
        <ul className="entries-list">
          {rows.map((r) => {
            const deleted = r.record.status === 'deleted';
            const isEntry = r.kind === 'entry';
            return (
              <li key={`${r.kind}-${r.record.id}`} className={`entry-row${deleted ? ' entry-deleted' : ''}`}>
                <div className="entry-main">
                  <strong>{nameOf(r.record.customerId)}</strong>
                  <span className="entry-time">{formatTime(r.record.timestamp)}</span>
                </div>
                <div className="entry-detail">
                  {isEntry ? (
                    <span>{r.record.items.map((l) => `${l.quantity} × ${l.name}`).join(', ')}</span>
                  ) : (
                    <Label en="Payment" />
                  )}
                </div>
                <div className={`entry-amount ${isEntry ? 'entry-credit' : 'entry-payment'}`}>
                  {isEntry ? '+' : '−'}₹{r.record.amount}
                </div>
                <div className={`entry-status badge ${deleted ? 'badge-deleted' : 'badge-saved'}`}>
                  {deleted ? (
                    <>
                      <Label en="deleted" />
                      {r.record.deletedAt !== undefined && (
                        <span className="entry-time"> {formatTime(r.record.deletedAt)}</span>
                      )}
                    </>
                  ) : (
                    <Label en="saved" />
                  )}
                </div>
                <div className="entry-balance">
                  <Label en="Balance" /> ₹{runningBalance(r, entries, payments)}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
