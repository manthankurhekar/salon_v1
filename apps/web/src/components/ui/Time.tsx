import { DEFAULT_TIMEZONE, formatTime12 } from '@salonos/shared';
import { cn } from '@/lib/cn';

export interface TimeProps {
  /** UTC ISO instant from the API. */
  iso: string;
  /** Salon timezone (default Asia/Kolkata). */
  tz?: string;
  className?: string;
}

/** "11:45 AM" in the salon's timezone. */
export function Time({ iso, tz = DEFAULT_TIMEZONE, className }: TimeProps) {
  return (
    <time dateTime={iso} className={cn('tabular-nums', className)}>
      {formatTime12(iso, tz)}
    </time>
  );
}
