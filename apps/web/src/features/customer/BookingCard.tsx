import { formatDateShort, formatINR, utcToZoned, type AppointmentDTO, type AppointmentStatus } from '@salonos/shared';
import { ChevronRight } from 'lucide-react';
import { Link } from 'react-router';
import { Card, Skeleton, StatusTag } from '@/components/ui';
import { formatTimeRange } from './booking';

/** Customer wording for a status (the tag colour comes from StatusTag). */
export function customerStatusLabel(status: AppointmentStatus): string | undefined {
  if (status === 'pending') return 'Waiting for approval';
  return undefined; // StatusTag's own label ("Confirmed", "Cancelled", …)
}

/**
 * Who ended the booking, and why, in plain words. Null while the booking is still on.
 * - customer → "You cancelled this booking"
 * - salon → "Cancelled by the salon · <reason>" ("Declined by the salon" for a request it said no to)
 * - system → "Ended automatically · Not approved in time"
 */
export function cancellationNote(a: Pick<AppointmentDTO, 'status' | 'cancellation'>): string | null {
  const c = a.cancellation;
  if (!c) return null;
  const reason = c.reason?.trim();
  if (c.by === 'customer') return 'You cancelled this booking';
  const who = c.by === 'salon' ? (a.status === 'rejected' ? 'Declined by the salon' : 'Cancelled by the salon') : 'Ended automatically';
  return reason ? `${who} · ${reason}` : who;
}

/** "Sat, 20 Dec" in the salon's timezone. */
export function bookingDate(a: Pick<AppointmentDTO, 'startAt' | 'timezone'>): string {
  return formatDateShort(utcToZoned(a.startAt, a.timezone).date);
}

/** One booking in "My bookings": salon, date · time, services, status, price. */
export function BookingCard({ booking }: { booking: AppointmentDTO }) {
  const services = booking.items.map((i) => i.name).join(' + ');
  return (
    <Card asChild interactive padding="none">
      <Link to={`/bookings/${booking.id}`} className="flex items-center gap-3 px-4 py-3.5">
        <div className="min-w-0 flex-1">
          <div className="flex items-start justify-between gap-3">
            <h3 className="truncate text-base font-semibold text-ink">{booking.salonName}</h3>
            <StatusTag status={booking.status} source={booking.source} label={customerStatusLabel(booking.status)} size="sm" className="mt-0.5" />
          </div>
          <p className="mt-1 text-sm text-ink">
            {bookingDate(booking)} · {formatTimeRange(booking.startAt, booking.totalDurationMin, booking.timezone)}
          </p>
          <p className="mt-0.5 truncate text-sm text-muted">
            {services} · with {booking.stylistName}
          </p>
          <p className="mt-1 text-sm font-semibold text-ink tabular-nums">{formatINR(booking.totalPaise)}</p>
        </div>
        <ChevronRight aria-hidden="true" className="size-5 shrink-0 text-subtle" />
      </Link>
    </Card>
  );
}

export function BookingCardSkeleton() {
  return (
    <div className="rounded-2xl border border-line bg-card px-4 py-3.5">
      <div className="flex justify-between">
        <Skeleton className="h-4 w-40" />
        <Skeleton className="h-5 w-20 rounded-full" />
      </div>
      <Skeleton className="mt-2.5 h-3.5 w-52" />
      <Skeleton className="mt-2 h-3.5 w-36" />
      <Skeleton className="mt-2 h-3.5 w-14" />
    </div>
  );
}
