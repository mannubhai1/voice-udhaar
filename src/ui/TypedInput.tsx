import { useState } from 'react';
import type { FormEvent } from 'react';
import { Label } from './Bilingual';

export interface TypedInputProps {
  /** The hook's submitText: same parse and transition path as speech (REQ-004.10, 004.11). */
  onSubmit(text: string): void;
  /** Set while the text was understood but not saved yet. */
  waiting?: 'yes' | 'choice' | null;
}

export function TypedInput({ onSubmit, waiting = null }: TypedInputProps) {
  const [text, setText] = useState('');
  const submit = (e: FormEvent): void => {
    e.preventDefault();
    const t = text.trim();
    if (!t) return;
    onSubmit(t);
    setText('');
  };
  return (
    <form className="typed-input" onSubmit={submit}>
      <label htmlFor="typed-text">
        <Label en="Type here" />
      </label>
      <div className="typed-row">
        <input
          id="typed-text"
          type="text"
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Add 2 chai for Rohan"
          autoComplete="off"
        />
        <button type="submit" className="btn btn-primary">
          <Label en="Send" />
        </button>
      </div>
      {waiting && (
        <p className="input-status" role="status">
          <Label en={waiting === 'yes' ? 'Waiting for your Yes' : 'Waiting for your choice'} />
        </p>
      )}
    </form>
  );
}
