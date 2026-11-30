import { Label } from './Bilingual';

export interface TranscriptProps {
  interim: string;
  final: string;
}

/** Interim text while speaking, then the final text; sits directly above the mic (REQ-005.4). */
export function Transcript({ interim, final }: TranscriptProps) {
  const text = interim || final;
  return (
    <section className="transcript" aria-live="polite">
      <Label en="You said" className="section-label" />
      <p className={interim ? 'transcript-interim' : 'transcript-final'}>{text || '—'}</p>
    </section>
  );
}
