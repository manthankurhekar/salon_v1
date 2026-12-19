import { cn } from '@/lib/cn';
import type { FitView } from './logic';

export interface StylistFitCardProps {
  name: string;
  view: FitView;
  selected: boolean;
  onSelect: () => void;
}

const TAG: Record<FitView['tone'], string> = {
  fits: 'bg-confirmed-bg text-confirmed-fg',
  short: 'bg-pending-bg text-pending-fg',
  none: 'bg-completed-bg text-completed-fg',
};

/**
 * One stylist on the Add walk-in screen. Green tag = fits now, amber = only a short gap (can still be
 * booked at "Fits at …"), grey = can't be picked (the reason is written on the card).
 * Use inside an element with role="radiogroup".
 */
export function StylistFitCard({ name, view, selected, onSelect }: StylistFitCardProps) {
  const disabled = !view.selectable;
  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      aria-disabled={disabled || undefined}
      onClick={() => {
        if (!disabled) onSelect();
      }}
      className={cn(
        'flex w-full min-h-16 flex-col items-start gap-1.5 rounded-2xl px-4 py-3 text-left transition-colors',
        selected ? 'border-2 border-ink bg-white px-[15px] py-[11px]' : 'border border-line',
        !selected && !disabled && 'bg-white/70 hover:border-line-strong hover:bg-white',
        disabled && 'cursor-not-allowed bg-bg',
      )}
    >
      <span className={cn('text-base font-semibold', disabled ? 'text-muted' : 'text-ink')}>{name}</span>
      <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <span className={cn('inline-flex rounded-full px-2.5 py-0.5 text-[13px] font-semibold', TAG[view.tone])}>{view.tag}</span>
        {view.note && <span className={cn('text-[13px] font-medium', view.selectable ? 'text-ink' : 'text-muted')}>{view.note}</span>}
      </span>
    </button>
  );
}
