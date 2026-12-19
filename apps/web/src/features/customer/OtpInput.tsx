import { useEffect, useRef, type ClipboardEvent, type KeyboardEvent } from 'react';
import { cn } from '@/lib/cn';

export const OTP_LENGTH = 6;

export interface OtpInputProps {
  /** digits typed so far ("" … "123456") */
  value: string;
  onChange: (value: string) => void;
  /** called once all 6 digits are in */
  onComplete?: (code: string) => void;
  invalid?: boolean;
  disabled?: boolean;
  autoFocus?: boolean;
  /** id for the first box (so a <label htmlFor> can point at it) */
  id?: string;
  'aria-describedby'?: string;
}

/** Keep digits only, at most 6. */
export function cleanCode(raw: string): string {
  return raw.replace(/\D/g, '').slice(0, OTP_LENGTH);
}

/**
 * Six boxes for the login code. Typing moves to the next box, Backspace on an empty box goes back,
 * pasting (or the phone's SMS autofill) fills all boxes at once.
 */
export function OtpInput({
  value,
  onChange,
  onComplete,
  invalid = false,
  disabled = false,
  autoFocus = false,
  id,
  'aria-describedby': describedBy,
}: OtpInputProps) {
  const refs = useRef<Array<HTMLInputElement | null>>([]);
  const digits = Array.from({ length: OTP_LENGTH }, (_, i) => value[i] ?? '');

  // Focus the first empty box on mount, and again when the boxes come back after a check (they are
  // disabled while the code is being verified, which drops the focus).
  useEffect(() => {
    if (autoFocus && !disabled) refs.current[Math.min(value.length, OTP_LENGTH - 1)]?.focus();
    // value is read on purpose only when these change
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [autoFocus, disabled]);

  const focusBox = (i: number) => {
    const el = refs.current[Math.max(0, Math.min(OTP_LENGTH - 1, i))];
    el?.focus();
    el?.select();
  };

  const commit = (next: string) => {
    const clean = cleanCode(next);
    onChange(clean);
    if (clean.length === OTP_LENGTH && clean !== value) onComplete?.(clean);
    return clean;
  };

  const setAt = (index: number, typed: string) => {
    const incoming = typed.replace(/\D/g, '');
    if (!incoming) return;
    if (incoming.length === 1 && index < value.length) {
      // fixing one digit in the middle: replace it, keep the others
      commit(value.slice(0, index) + incoming + value.slice(index + 1));
      focusBox(index + 1);
      return;
    }
    // Several digits at once (autofill / paste), or typing at the end: fill from this box onwards.
    const next = commit(value.slice(0, index) + incoming);
    focusBox(Math.min(next.length, OTP_LENGTH - 1));
  };

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>, index: number) => {
    if (/^\d$/.test(e.key) && !e.metaKey && !e.ctrlKey && !e.altKey) {
      // Handle digits here: typing the same digit over a selected box changes nothing in the DOM,
      // so no change event would fire and the cursor would not move on.
      e.preventDefault();
      setAt(index, e.key);
      return;
    }
    if (e.key === 'Backspace') {
      e.preventDefault();
      if (digits[index]) {
        commit(value.slice(0, index) + value.slice(index + 1));
        focusBox(index);
      } else if (index > 0) {
        commit(value.slice(0, index - 1) + value.slice(index));
        focusBox(index - 1);
      }
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      focusBox(index - 1);
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      focusBox(index + 1);
    }
  };

  const onPaste = (e: ClipboardEvent<HTMLInputElement>) => {
    e.preventDefault();
    const pasted = cleanCode(e.clipboardData.getData('text'));
    if (!pasted) return;
    const next = commit(pasted);
    focusBox(Math.min(next.length, OTP_LENGTH - 1));
  };

  return (
    <div className="flex justify-between gap-2" role="group" aria-label="6-digit code">
      {digits.map((d, i) => (
        <input
          key={i}
          ref={(el) => {
            refs.current[i] = el;
          }}
          id={i === 0 ? id : undefined}
          aria-describedby={i === 0 ? describedBy : undefined}
          aria-label={`Digit ${i + 1} of ${OTP_LENGTH}`}
          aria-invalid={invalid || undefined}
          type="text"
          inputMode="numeric"
          pattern="[0-9]*"
          autoComplete={i === 0 ? 'one-time-code' : 'off'}
          // the first box takes the whole code from SMS autofill; the others take one digit
          maxLength={i === 0 ? OTP_LENGTH : 1}
          disabled={disabled}
          value={d}
          onChange={(e) => {
            const v = e.target.value;
            if (v === '') return; // handled by Backspace
            // When the box already had a digit, the new one is whatever is not the old one.
            const typed = d && v.length > 1 && v.startsWith(d) ? v.slice(1) : v;
            setAt(i, typed);
          }}
          onKeyDown={(e) => onKeyDown(e, i)}
          onPaste={onPaste}
          onFocus={(e) => e.target.select()}
          className={cn(
            'h-14 w-full min-w-0 max-w-14 rounded-[14px] border bg-white text-center text-2xl font-semibold text-ink tabular-nums outline-none transition-colors',
            'focus:border-ink focus:ring-1 focus:ring-ink disabled:bg-bg disabled:opacity-70',
            invalid ? 'border-danger focus:ring-danger' : 'border-line',
          )}
        />
      ))}
    </div>
  );
}
