import { addDaysToDate, formatDateWithYear } from '@salonos/shared';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { cn } from '@/lib/cn';

export interface DateNavProps {
  date: string;
  onChange: (date: string) => void;
  className?: string;
}

/** ‹  Sat, 19 Dec 2026  › */
export function DateNav({ date, onChange, className }: DateNavProps) {
  const btn =
    'inline-flex size-12 shrink-0 items-center justify-center rounded-[14px] bg-beige text-ink transition-colors hover:bg-beige-strong [&_svg]:size-5';
  return (
    <div className={cn('flex items-center gap-3', className)}>
      <button type="button" className={btn} aria-label="Previous day" onClick={() => onChange(addDaysToDate(date, -1))}>
        <ChevronLeft aria-hidden="true" />
      </button>
      <p className="min-w-0 flex-1 truncate text-center text-[17px] font-bold text-ink" aria-live="polite">
        {formatDateWithYear(date)}
      </p>
      <button type="button" className={btn} aria-label="Next day" onClick={() => onChange(addDaysToDate(date, 1))}>
        <ChevronRight aria-hidden="true" />
      </button>
    </div>
  );
}
