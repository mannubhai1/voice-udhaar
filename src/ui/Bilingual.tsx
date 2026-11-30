import type { ReactNode } from 'react';

/** Label: English text (REQ-004.7). */
export function Label({ en, className }: { en: string; className?: string }) {
  return <span className={`label ${className ?? ''}`.trim()}>{en}</span>;
}

/** Reply text, English only. */
export function ReplyText({ text }: { text: string }) {
  return (
    <div className="reply-text">
      <p className="reply-en">{text}</p>
    </div>
  );
}

export function Row({ children }: { children: ReactNode }) {
  return <div className="row">{children}</div>;
}

export function formatTime(ms: number): string {
  const d = new Date(ms);
  const pad = (n: number): string => String(n).padStart(2, '0');
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}
