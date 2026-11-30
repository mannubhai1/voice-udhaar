import type { RecognizerLang } from '../speech/recognizer';

export interface LanguageToggleProps {
  value: RecognizerLang;
  onChange(lang: RecognizerLang): void;
}

const OPTIONS: ReadonlyArray<{ lang: RecognizerLang; label: string }> = [
  { lang: 'en-IN', label: 'English' },
  { lang: 'hi-IN', label: 'Hinglish' },
];

/** Small two-way toggle for the mic language: English (en-IN) or Hinglish (hi-IN). */
export function LanguageToggle({ value, onChange }: LanguageToggleProps) {
  return (
    <div className="lang-toggle" role="group" aria-label="Mic language">
      {OPTIONS.map((o) => (
        <button
          key={o.lang}
          type="button"
          className={`lang-option${value === o.lang ? ' lang-active' : ''}`}
          aria-pressed={value === o.lang}
          onClick={() => onChange(o.lang)}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}
