import { Label } from './Bilingual';

/** Ten example phrases: order, balance, payment, undo, duplicate and setup (REQ-004.8). */
export const TRY_PHRASES: readonly string[] = [
  'Aman ke naam pe 3 shikanji add karo', // order (Hinglish)
  'Add 2 sandwich for Priya', // order (English)
  'Priya ko ek cold coffee', // order
  'Sharma ji ko do paani', // order; say it twice quickly to see the duplicate check
  'Aman kitna baaki', // balance
  'How much does Aman owe', // balance (English)
  'Priya ne 200 rupaye diye', // payment
  'hata do', // undo
  'Naya customer, Amit', // setup: customer
  'Menu mein chai add karo, 15 rupaye', // setup: menu item
];

export interface TryListProps {
  /** The hook's submitText: same path as typed text (REQ-004.9). */
  onSubmit(text: string): void;
}

export function TryList({ onSubmit }: TryListProps) {
  return (
    <section className="try-list" aria-labelledby="try-heading">
      <h2 id="try-heading">
        <Label en="Try saying" />
      </h2>
      <ul className="try-grid">
        {TRY_PHRASES.map((phrase) => (
          <li key={phrase}>
            <button type="button" className="btn try-phrase" onClick={() => onSubmit(phrase)}>
              {phrase}
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}
