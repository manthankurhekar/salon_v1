import { formatDateShort, formatMonthYear, parseDateStr, weekdayOf, weekdayShort, type AvailabilityDateDTO } from '@salonos/shared';
import { useEffect, useRef } from 'react';
import { Skeleton } from '@/components/ui';
import { cn } from '@/lib/cn';

export interface DateStripProps {
  dates: readonly AvailabilityDateDTO[];
  value: string | null;
  onChange: (date: string) => void;
  className?: string;
}

/** Month label + a row of days ("Sat 19"). Days with no free time are faded and can't be picked. */
export function DateStrip({ dates, value, onChange, className }: DateStripProps) {
  const selectedRef = useRef<HTMLButtonElement | null>(null);
  const monthOf = value ?? dates[0]?.date ?? null;

  // keep the chosen day in view when the list scrolls sideways
  useEffect(() => {
    selectedRef.current?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
  }, [value]);

  return (
    <div className={className}>
      {monthOf && <p className="mb-2 text-sm font-medium text-muted">{formatMonthYear(monthOf)}</p>}
      <div className="no-scrollbar -mx-5 flex gap-2 overflow-x-auto px-5 pb-1 md:mx-0 md:px-0" role="group" aria-label="Pick a day">
        {dates.map((d) => {
          const selected = d.date === value;
          const disabled = !d.available;
          const day = parseDateStr(d.date).d;
          const reason = d.closed ? 'closed' : 'no free time';
          return (
            <button
              key={d.date}
              ref={selected ? selectedRef : undefined}
              type="button"
              disabled={disabled}
              aria-pressed={selected}
              aria-label={`${formatDateShort(d.date)}${disabled ? `, ${reason}` : ''}`}
              onClick={() => onChange(d.date)}
              className={cn(
                // phones: 7 days fill the row (more scroll sideways); wider screens: every day shares the row
                'flex h-[60px] min-w-11 shrink-0 basis-[calc((100%-3rem)/7)] flex-col items-center justify-center rounded-[14px] leading-tight transition-colors md:min-w-12 md:flex-1 md:basis-0',
                selected
                  ? 'bg-ink text-white'
                  : disabled
                    ? 'cursor-not-allowed bg-beige/40 text-subtle'
                    : 'bg-beige text-ink hover:bg-beige-strong',
              )}
            >
              <span className={cn('text-[15px]', selected ? 'font-semibold' : 'font-medium')}>{weekdayShort(weekdayOf(d.date))}</span>
              <span className={cn('text-[17px] font-bold', disabled && 'line-through decoration-1')}>{day}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function DateStripSkeleton({ days = 7 }: { days?: number }) {
  return (
    <div>
      <Skeleton className="mb-2 h-4 w-28" />
      <div className="flex gap-2">
        {Array.from({ length: days }, (_, i) => (
          <Skeleton key={i} className="h-[60px] min-w-12 flex-1 rounded-[14px]" />
        ))}
      </div>
    </div>
  );
}
