import { formatTime12, type CalendarDTO } from '@salonos/shared';
import { Skeleton } from '@/components/ui';
import { cn } from '@/lib/cn';
import { useApiQuery } from '@/lib/useApi';
import { freeStartTimes, timelineRange, type MinuteRange } from './logic';
import { bizKeys } from './queries';

export interface UseFreeStartsInput {
  salonId: string;
  date: string;
  stylistId: string | null;
  /** minutes the booking holds (whole 15-minute blocks) */
  holdMin: number;
  excludeAppointmentId?: string;
  overrideRules?: boolean;
  enabled?: boolean;
}

/**
 * Free start times for one stylist on one day, worked out from the day view data (same rules as the
 * server). "Ignore working hours" opens 2 hours before and after the salon's day, still never over a booking.
 */
export function useFreeStarts({ salonId, date, stylistId, holdMin, excludeAppointmentId, overrideRules = false, enabled = true }: UseFreeStartsInput) {
  const cal = useApiQuery<CalendarDTO>(bizKeys.calendar(salonId, date), `/biz/salons/${salonId}/calendar`, {
    query: { date },
    enabled: Boolean(salonId) && enabled,
    // free time must be fresh
    staleTime: 0,
  });
  const stylist = cal.data?.stylists.find((s) => s.stylistId === stylistId) ?? null;
  let starts: number[] = [];
  if (cal.data && stylist && holdMin > 0) {
    const r = timelineRange(cal.data);
    const wide: MinuteRange = { startMin: Math.max(0, r.startMin - 120), endMin: Math.min(24 * 60, r.endMin + 120) };
    starts = freeStartTimes({
      date,
      tz: cal.data.timezone,
      stylist,
      holdMin,
      now: new Date(),
      excludeAppointmentId,
      overrideRules,
      overrideRange: wide,
    });
  }
  return { cal, stylist, starts, tz: cal.data?.timezone ?? null };
}

export interface TimeGridProps {
  starts: number[];
  /** chosen start (UTC ISO) */
  value: string | null;
  onChange: (iso: string) => void;
  tz: string;
  loading?: boolean;
  emptyText: string;
  'aria-labelledby'?: string;
}

/** Grid of free start times ("11:45 AM"). */
export function TimeGrid({ starts, value, onChange, tz, loading = false, emptyText, ...rest }: TimeGridProps) {
  if (loading) {
    return (
      <div role="status" aria-label="Loading free times" className="grid grid-cols-3 gap-2 sm:grid-cols-4">
        {Array.from({ length: 9 }, (_, i) => (
          <Skeleton key={i} className="h-11 rounded-xl" />
        ))}
      </div>
    );
  }
  if (starts.length === 0) {
    return <p className="rounded-2xl border border-dashed border-line-strong px-4 py-5 text-center text-sm text-muted">{emptyText}</p>;
  }
  const chosen = value ? new Date(value).getTime() : null;
  return (
    <div role="radiogroup" aria-labelledby={rest['aria-labelledby']} className="grid grid-cols-3 gap-2 sm:grid-cols-4">
      {starts.map((t) => {
        const selected = t === chosen;
        const iso = new Date(t).toISOString();
        return (
          <button
            key={t}
            type="button"
            role="radio"
            aria-checked={selected}
            onClick={() => onChange(iso)}
            className={cn(
              'h-11 rounded-xl text-[15px] font-semibold tabular-nums transition-colors',
              selected ? 'bg-ink text-white' : 'border border-line bg-white text-ink hover:border-line-strong',
            )}
          >
            {formatTime12(iso, tz)}
          </button>
        );
      })}
    </div>
  );
}
