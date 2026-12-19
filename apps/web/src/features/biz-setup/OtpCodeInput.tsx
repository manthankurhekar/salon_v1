import { useEffect, useRef, useState, type SyntheticEvent } from 'react';
import { cn } from '@/lib/cn';

export interface OtpCodeInputProps {
  /** digits typed so far (0–6 characters) */
  value: string;
  onChange: (value: string) => void;
  /** called once when the last digit is filled */
  onComplete?: (code: string) => void;
  length?: number;
  invalid?: boolean;
  disabled?: boolean;
  autoFocus?: boolean;
  'aria-describedby'?: string;
}

/**
 * Six code boxes backed by ONE real text input laid over them (invisible).
 * Typing, Backspace, paste and the phone's "from Messages" code suggestion all work natively,
 * and focus never has to jump between boxes.
 */
export function OtpCodeInput({
  value,
  onChange,
  onComplete,
  length = 6,
  invalid,
  disabled,
  autoFocus,
  'aria-describedby': describedBy,
}: OtpCodeInputProps) {
  const ref = useRef<HTMLInputElement>(null);
  const [focused, setFocused] = useState(false);
  const digits = Array.from({ length }, (_, i) => value[i] ?? '');
  const active = Math.min(value.length, length - 1);

  useEffect(() => {
    if (autoFocus) ref.current?.focus();
  }, [autoFocus]);

  // A disabled input loses focus (e.g. while the code is checked). Give it back when it is enabled again,
  // so the user can type a new code straight away.
  const hadFocus = useRef(false);
  useEffect(() => {
    if (disabled) hadFocus.current = hadFocus.current || focused;
    else if (hadFocus.current) {
      hadFocus.current = false;
      ref.current?.focus();
    }
  }, [disabled, focused]);

  // Keep the caret at the end, so new digits are always added after the last one.
  const caretToEnd = (e: SyntheticEvent<HTMLInputElement>) => {
    const el = e.currentTarget;
    const end = el.value.length;
    if (el.selectionStart !== end || el.selectionEnd !== end) el.setSelectionRange(end, end);
  };

  return (
    <div className="relative">
      <div aria-hidden="true" className="flex justify-between gap-2">
        {digits.map((d, i) => (
          <div
            key={i}
            className={cn(
              'flex h-14 w-full min-w-0 max-w-14 items-center justify-center rounded-[14px] border bg-white text-xl font-semibold text-ink tabular-nums transition-colors',
              invalid ? 'border-danger' : 'border-line',
              focused && i === active && !disabled && (invalid ? 'ring-1 ring-danger' : 'border-ink ring-1 ring-ink'),
              disabled && 'bg-bg opacity-70',
            )}
          >
            {d || (focused && i === active && !disabled ? <span className="h-6 w-px animate-pulse bg-ink" /> : null)}
          </div>
        ))}
      </div>
      <input
        ref={ref}
        value={value}
        inputMode="numeric"
        autoComplete="one-time-code"
        pattern="[0-9]*"
        maxLength={length}
        aria-label={`${length}-digit code`}
        aria-invalid={invalid || undefined}
        aria-describedby={describedBy}
        disabled={disabled}
        onFocus={(e) => {
          setFocused(true);
          caretToEnd(e);
        }}
        onBlur={() => setFocused(false)}
        onClick={caretToEnd}
        onSelect={caretToEnd}
        onChange={(e) => {
          const next = e.target.value.replace(/\D/g, '').slice(0, length);
          if (next === value) return;
          onChange(next);
          if (next.length === length) onComplete?.(next);
        }}
        // Invisible but still the thing you tap and type into. 16px text stops iOS from zooming in.
        className="absolute inset-0 h-full w-full cursor-text rounded-[14px] bg-transparent text-base text-transparent caret-transparent opacity-0 outline-none selection:bg-transparent disabled:cursor-not-allowed"
      />
    </div>
  );
}

/** Seconds left before a code can be sent again. `start(30)` begins a new countdown. */
export function useCountdown(): { secondsLeft: number; start: (seconds: number) => void } {
  const [endsAt, setEndsAt] = useState<number | null>(null);
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    if (endsAt === null) return;
    const id = window.setInterval(() => {
      const t = Date.now();
      setNow(t);
      if (t >= endsAt) window.clearInterval(id);
    }, 500);
    return () => window.clearInterval(id);
  }, [endsAt]);

  const secondsLeft = endsAt === null ? 0 : Math.max(0, Math.ceil((endsAt - now) / 1000));
  return {
    secondsLeft,
    start: (seconds: number) => {
      const t = Date.now();
      setNow(t);
      setEndsAt(t + seconds * 1000);
    },
  };
}
