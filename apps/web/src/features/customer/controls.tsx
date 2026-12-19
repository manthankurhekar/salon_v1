import { useId, type ReactNode } from 'react';
import { cn } from '@/lib/cn';

export interface CheckboxRowProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: ReactNode;
  hint?: ReactNode;
  disabled?: boolean;
  className?: string;
}

/** A tick box with its text; the whole row (at least 44px tall) can be tapped. */
export function CheckboxRow({ checked, onChange, label, hint, disabled, className }: CheckboxRowProps) {
  const id = useId();
  return (
    <label
      htmlFor={id}
      className={cn('flex min-h-11 cursor-pointer items-start gap-3 py-2', disabled && 'cursor-not-allowed opacity-60', className)}
    >
      <input
        id={id}
        type="checkbox"
        checked={checked}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
        className="mt-0.5 size-5 shrink-0 cursor-pointer rounded accent-ink"
      />
      <span className="min-w-0">
        <span className="block text-[15px] leading-snug text-ink">{label}</span>
        {hint && <span className="mt-0.5 block text-[13px] text-muted">{hint}</span>}
      </span>
    </label>
  );
}

export interface SwitchRowProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: ReactNode;
  hint?: ReactNode;
  disabled?: boolean;
  className?: string;
}

/** On/off switch row (profile settings). The text says what it controls; the switch has role="switch". */
export function SwitchRow({ checked, onChange, label, hint, disabled, className }: SwitchRowProps) {
  const labelId = useId();
  const hintId = useId();
  return (
    <div className={cn('flex min-h-14 items-center gap-4 py-2', className)}>
      <div className="min-w-0 flex-1">
        <p id={labelId} className="text-[15px] font-medium text-ink">
          {label}
        </p>
        {hint && (
          <p id={hintId} className="mt-0.5 text-[13px] text-muted">
            {hint}
          </p>
        )}
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-labelledby={labelId}
        aria-describedby={hint ? hintId : undefined}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className="flex h-11 w-14 shrink-0 items-center justify-center disabled:cursor-not-allowed disabled:opacity-50"
      >
        <span
          aria-hidden="true"
          className={cn(
            'relative inline-flex h-7 w-12 items-center rounded-full transition-colors',
            checked ? 'bg-ink' : 'bg-beige-strong',
          )}
        >
          <span
            className={cn(
              'inline-block size-5.5 rounded-full bg-white shadow-sm transition-transform',
              checked ? 'translate-x-[24px]' : 'translate-x-[3px]',
            )}
          />
        </span>
      </button>
    </div>
  );
}
