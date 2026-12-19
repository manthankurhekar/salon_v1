import { formatHHmm12, type SlotDTO } from '@salonos/shared';
import { Skeleton } from '@/components/ui';
import { cn } from '@/lib/cn';

export interface TimeSlotGridProps {
  slots: readonly SlotDTO[];
  /** chosen slot's startAt (UTC ISO) */
  value: string | null;
  onChange: (startAt: string) => void;
  /** e.g. the booking's current time while rescheduling: shown, but can't be picked */
  currentStartAt?: string | null;
  className?: string;
}

/**
 * 3-column grid of start times ("10:00 AM"). Taken times are struck out and can't be picked.
 * The text is the salon-local time the API sends ("14:30" → "2:30 PM").
 */
export function TimeSlotGrid({ slots, value, onChange, currentStartAt, className }: TimeSlotGridProps) {
  return (
    <ul className={cn('grid grid-cols-3 gap-2.5 md:grid-cols-4', className)} aria-label="Start times">
      {slots.map((slot) => {
        const label = formatHHmm12(slot.time);
        const isCurrent = currentStartAt != null && slot.startAt === currentStartAt;
        const disabled = !slot.available || isCurrent;
        const selected = !disabled && slot.startAt === value;
        return (
          <li key={slot.startAt}>
            <button
              type="button"
              disabled={disabled}
              aria-pressed={selected}
              aria-label={isCurrent ? `${label}, your current time` : disabled ? `${label}, not available` : label}
              onClick={() => onChange(slot.startAt)}
              className={cn(
                'flex h-12 w-full flex-col items-center justify-center rounded-[14px] text-[15px] tabular-nums transition-colors',
                selected
                  ? 'bg-ink font-semibold text-white'
                  : isCurrent
                    ? 'cursor-not-allowed border border-dashed border-line-strong bg-white font-medium text-muted'
                    : disabled
                      ? 'cursor-not-allowed bg-beige/40 font-medium text-subtle line-through decoration-1'
                      : 'bg-beige font-medium text-ink hover:bg-beige-strong',
              )}
            >
              <span>{label}</span>
              {isCurrent && <span className="text-[11px] leading-none font-medium no-underline">Your time</span>}
            </button>
          </li>
        );
      })}
    </ul>
  );
}

export function TimeSlotGridSkeleton({ count = 9 }: { count?: number }) {
  return (
    <div className="grid grid-cols-3 gap-2.5 md:grid-cols-4" aria-hidden="true">
      {Array.from({ length: count }, (_, i) => (
        <Skeleton key={i} className="h-12 rounded-[14px]" />
      ))}
    </div>
  );
}
