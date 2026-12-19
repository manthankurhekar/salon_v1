import { formatDateShort, formatTime12, utcToZoned, type AppointmentDTO } from '@salonos/shared';
import type { ReactNode } from 'react';
import { Card, Price, Skeleton } from '@/components/ui';
import { cn } from '@/lib/cn';
import { bookingDate } from './BookingCard';
import { formatDuration, formatTimeRange } from './booking';

/** UTC instant → "Tue, 23 Dec, 1:00 PM" in the salon's timezone. */
export function formatDateTimeShort(iso: string, tz: string): string {
  return `${formatDateShort(utcToZoned(iso, tz).date)}, ${formatTime12(iso, tz)}`;
}

function Row({ label, children, className }: { label: ReactNode; children: ReactNode; className?: string }) {
  return (
    <div className={cn('flex items-start justify-between gap-4 py-3', className)}>
      <dt className="shrink-0 text-sm text-muted">{label}</dt>
      <dd className="min-w-0 text-right text-[15px] font-medium text-ink">{children}</dd>
    </div>
  );
}

/** Date, time, stylist, services with prices, discount and total for one booking. */
export function BookingDetailsCard({
  booking,
  showSalon = false,
  className,
}: {
  booking: AppointmentDTO;
  showSalon?: boolean;
  className?: string;
}) {
  const discount = booking.discountPaise > 0;
  return (
    <Card padding="none" className={cn('px-4', className)}>
      <dl className="divide-y divide-line">
        {showSalon && <Row label="Salon">{booking.salonName}</Row>}
        <Row label="Date">{bookingDate(booking)}</Row>
        <Row label="Time">
          <span className="tabular-nums">{formatTimeRange(booking.startAt, booking.totalDurationMin, booking.timezone)}</span>
          <span className="block text-[13px] font-normal text-muted">{formatDuration(booking.totalDurationMin)}</span>
        </Row>
        <Row label="Stylist">{booking.stylistName}</Row>
        <div className="py-3">
          <dt className="text-sm text-muted">Services</dt>
          <dd className="mt-1.5">
            <ul className="flex flex-col gap-1.5">
              {booking.items.map((item) => (
                <li key={item.serviceId} className="flex items-baseline justify-between gap-4">
                  <span className="min-w-0 text-[15px] text-ink">
                    {item.name} <span className="text-[13px] text-muted">· {formatDuration(item.durationMin)}</span>
                  </span>
                  <Price paise={item.pricePaise} className="shrink-0 text-[15px] text-ink" />
                </li>
              ))}
            </ul>
          </dd>
        </div>
        {discount && (
          <Row label={booking.couponCode ? `Discount (${booking.couponCode})` : 'Discount'}>
            <span className="text-success tabular-nums">− <Price paise={booking.discountPaise} /></span>
          </Row>
        )}
        <Row label="Total" className="items-center">
          <span className="flex items-baseline gap-2">
            {discount && <Price paise={booking.subtotalPaise} strike className="text-sm font-normal" />}
            <Price paise={booking.totalPaise} className="text-lg font-bold" />
          </span>
        </Row>
      </dl>
    </Card>
  );
}

export function BookingDetailsSkeleton() {
  return (
    <div className="rounded-2xl border border-line bg-card px-4">
      {Array.from({ length: 5 }, (_, i) => (
        <div key={i} className="flex justify-between border-b border-line py-3.5 last:border-b-0">
          <Skeleton className="h-4 w-16" />
          <Skeleton className="h-4 w-32" />
        </div>
      ))}
    </div>
  );
}
