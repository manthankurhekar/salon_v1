import { useId, type ReactNode } from 'react';
import { cn } from '@/lib/cn';

export interface SwitchRowProps {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: ReactNode;
  hint?: ReactNode;
  className?: string;
}

/** A full-width row with an on/off switch (whole row is the touch target). */
export function SwitchRow({ checked, onChange, label, hint, className }: SwitchRowProps) {
  const hintId = useId();
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-describedby={hint ? hintId : undefined}
      onClick={() => onChange(!checked)}
      className={cn('flex min-h-14 w-full items-center gap-3 rounded-2xl border border-line bg-white px-4 py-3 text-left', className)}
    >
      <span className="min-w-0 flex-1">
        <span className="block text-[15px] font-semibold text-ink">{label}</span>
        {hint && (
          <span id={hintId} className="mt-0.5 block text-[13px] text-muted">
            {hint}
          </span>
        )}
      </span>
      <span
        aria-hidden="true"
        className={cn('relative h-7 w-12 shrink-0 rounded-full transition-colors', checked ? 'bg-ink' : 'bg-beige-strong')}
      >
        <span
          className={cn(
            'absolute top-0.5 left-0.5 size-6 rounded-full bg-white shadow-sm transition-transform',
            checked && 'translate-x-5',
          )}
        />
      </span>
    </button>
  );
}
