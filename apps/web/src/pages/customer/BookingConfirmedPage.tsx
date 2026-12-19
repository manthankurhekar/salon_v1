import { CalendarX, CircleCheck, Hourglass } from 'lucide-react';
import { Link, Navigate, useLocation, useParams } from 'react-router';
import { useCustomerAuth } from '@/auth';
import { Button, EmptyState, ErrorState, Page, Skeleton, StatusTag } from '@/components/ui';
import {
  BookingDetailsCard,
  BookingDetailsSkeleton,
  customerStatusLabel,
  formatDateTimeShort,
  useMyBooking,
} from '@/features/customer';
import { ApiError } from '@/lib/api';
import { cn } from '@/lib/cn';

function ConfirmedSkeleton() {
  return (
    <Page width="narrow">
      <div role="status" aria-label="Loading your booking" className="flex flex-col items-center pt-6 pb-6">
        <Skeleton className="size-16 rounded-full" />
        <Skeleton className="mt-4 h-7 w-48" />
        <Skeleton className="mt-2 h-4 w-60" />
      </div>
      <BookingDetailsSkeleton />
      <Skeleton className="mt-6 h-13 w-full rounded-[14px]" />
    </Page>
  );
}

/** Shown right after booking: "You're booked!" or "Booking sent" (waiting for the salon). */
export default function BookingConfirmedPage() {
  const { id = '' } = useParams();
  const { status } = useCustomerAuth();
  const location = useLocation();
  const booking = useMyBooking(id, status === 'authed' && Boolean(id));

  if (status === 'loading') return <ConfirmedSkeleton />;
  if (status === 'anon') {
    return <Navigate to={`/login?next=${encodeURIComponent(location.pathname + location.search)}`} replace />;
  }
  if (booking.isPending) return <ConfirmedSkeleton />;

  if (booking.isError) {
    const notFound = booking.error instanceof ApiError && (booking.error.status === 404 || booking.error.status === 400);
    return (
      <Page width="narrow">
        {notFound ? (
          <EmptyState
            icon={<CalendarX />}
            title="We couldn't find this booking"
            text="It may belong to another account. Your bookings are all in My bookings."
            action={
              <Button asChild size="md">
                <Link to="/bookings">View my bookings</Link>
              </Button>
            }
          />
        ) : (
          <ErrorState error={booking.error} onRetry={() => void booking.refetch()} retrying={booking.isFetching} />
        )}
      </Page>
    );
  }

  const b = booking.data;
  const pending = b.status === 'pending';
  const confirmed = b.status === 'confirmed' || b.status === 'in_progress';

  return (
    <Page width="narrow">
      <div className="flex flex-col items-center pt-4 pb-6 text-center md:pt-8">
        <div
          aria-hidden="true"
          className={cn(
            'flex size-16 items-center justify-center rounded-full [&_svg]:size-8',
            pending ? 'bg-pending-bg text-pending-fg' : confirmed ? 'bg-confirmed-bg text-confirmed-fg' : 'bg-beige text-ink',
          )}
        >
          {pending ? <Hourglass /> : confirmed ? <CircleCheck /> : <CalendarX />}
        </div>
        <h1 className="mt-4 text-2xl font-bold tracking-tight text-ink">
          {pending ? 'Booking sent' : confirmed ? "You're booked!" : 'Booking details'}
        </h1>
        <StatusTag status={b.status} source={b.source} label={customerStatusLabel(b.status)} className="mt-2" />
        <p className="mt-3 max-w-sm text-[15px] text-muted">
          {pending
            ? 'Waiting for the salon to approve. We will let you know when they reply.'
            : confirmed
              ? `See you at ${b.salonName}.`
              : 'This booking is no longer active.'}
        </p>
        {pending && b.pendingExpiresAt && (
          <p className="mt-2 max-w-sm text-sm text-muted">
            If the salon hasn't replied by {formatDateTimeShort(b.pendingExpiresAt, b.timezone)}, the request ends on its own
            and the time is freed.
          </p>
        )}
      </div>

      <BookingDetailsCard booking={b} showSalon />

      <div className="mt-6 flex flex-col gap-3">
        <Button asChild block>
          <Link to="/bookings">View my bookings</Link>
        </Button>
        <Button asChild variant="outline" block>
          <Link to="/">Back to home</Link>
        </Button>
      </div>
    </Page>
  );
}
