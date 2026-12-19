import { todayIn, type SlotDTO } from '@salonos/shared';
import { CalendarX } from 'lucide-react';
import { useEffect, useId, useMemo } from 'react';
import { EmptyState, ErrorState } from '@/components/ui';
import { withOwnBooking } from './booking';
import { DateStrip, DateStripSkeleton } from './DateStrip';
import { useAvailability, useAvailabilityDates } from './queries';
import { TimeSlotGrid, TimeSlotGridSkeleton } from './TimeSlotGrid';

/** How many days the strip shows (the salon's own limit can make it shorter). */
export const DATE_STRIP_DAYS = 14;

export interface SlotPickerProps {
  slug: string;
  timezone: string;
  serviceIds: readonly string[];
  stylistId: string;
  /** salon setting: how far ahead customers can book */
  maxAdvanceDays?: number;
  date: string | null;
  onDateChange: (date: string) => void;
  /** chosen start (UTC ISO) */
  value: string | null;
  onChange: (startAt: string | null) => void;
  /** rescheduling: the booking being moved (its own time counts as free, and its current time is marked) */
  own?: { id?: string; stylistId: string; startAt: string; blockEndAt: string } | null;
}

function closedText(reason: string | null | undefined): string {
  switch (reason) {
    case 'holiday':
      return 'The salon is closed for a holiday on this day.';
    case 'closed':
      return 'The salon is closed on this day.';
    case 'no_stylist':
      return 'No stylist who does these services is working on this day.';
    case 'out_of_range':
      return "This day can't be booked online yet.";
    default:
      return 'Every time on this day is taken.';
  }
}

/** Date strip + time grid, both always fetched fresh. Picks the first day with free time by itself. */
export function SlotPicker({
  slug,
  timezone,
  serviceIds,
  stylistId,
  maxAdvanceDays = 30,
  date,
  onDateChange,
  value,
  onChange,
  own,
}: SlotPickerProps) {
  const from = todayIn(timezone);
  const days = Math.max(1, Math.min(DATE_STRIP_DAYS, maxAdvanceDays + 1, 31));
  const dates = useAvailabilityDates(slug, serviceIds, stylistId, from, days, true, own?.id);
  const day = useAvailability(slug, date, serviceIds, stylistId, true, own?.id);
  const headingId = useId();

  // pick a day: keep the chosen one if it still has time, else the first day with free time
  useEffect(() => {
    if (!dates.data || dates.data.length === 0) return;
    const current = dates.data.find((d) => d.date === date);
    if (current?.available) return;
    if (current && date) return; // the customer chose a full day; keep it and show "no times"
    const first = dates.data.find((d) => d.available) ?? dates.data[0];
    if (first && first.date !== date) onDateChange(first.date);
  }, [dates.data, date, onDateChange]);

  const slots: SlotDTO[] = useMemo(() => {
    const raw = day.data?.slots ?? [];
    if (!own || !day.data) return raw;
    if (own.id) return raw; // the server already counted the booking's own time as free
    return withOwnBooking(raw, own, day.data.blocksNeeded);
  }, [day.data, own]);

  // a chosen time that is no longer free (after a refetch) is dropped
  useEffect(() => {
    if (!value || !day.data || day.isFetching) return;
    const slot = slots.find((s) => s.startAt === value);
    if (!slot || !slot.available) onChange(null);
  }, [slots, value, day.data, day.isFetching, onChange]);

  const hasFree = slots.some((s) => s.available && s.startAt !== own?.startAt);

  return (
    <div className="flex flex-col gap-5">
      {dates.isPending ? (
        <DateStripSkeleton />
      ) : dates.isError ? (
        <ErrorState title="Couldn't load the days" error={dates.error} onRetry={() => void dates.refetch()} retrying={dates.isFetching} />
      ) : (
        <DateStrip dates={dates.data} value={date} onChange={(d) => onDateChange(d)} />
      )}

      <section aria-labelledby={headingId}>
        <h2 id={headingId} className="mb-2 text-sm font-medium text-muted">
          Available times
        </h2>
        {!date || day.isPending ? (
          <TimeSlotGridSkeleton />
        ) : day.isError ? (
          <ErrorState title="Couldn't load the times" error={day.error} onRetry={() => void day.refetch()} retrying={day.isFetching} />
        ) : day.data.closedReason || !hasFree ? (
          <>
            <EmptyState
              icon={<CalendarX />}
              title="No free times on this day"
              text={`${closedText(day.data.closedReason)} Please try another day.`}
            />
            {slots.length > 0 && (
              <TimeSlotGrid className="mt-4" slots={slots} value={value} onChange={onChange} currentStartAt={own?.startAt} />
            )}
          </>
        ) : (
          <TimeSlotGrid slots={slots} value={value} onChange={onChange} currentStartAt={own?.startAt} />
        )}
      </section>
    </div>
  );
}
