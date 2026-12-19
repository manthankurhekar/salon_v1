import { formatIndianPhone, type SalonDetail } from '@salonos/shared';
import { CalendarX, CircleCheck, Phone } from 'lucide-react';
import { useState } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router';
import { Button, Card, EmptyState, ErrorState, Page, PageHeader, Skeleton, StatusTag } from '@/components/ui';
import {
  BookingDetailsCard,
  BookingDetailsSkeleton,
  CancelSheet,
  RescheduleSheet,
  ReviewForm,
  bookUrl,
  cancellationNote,
  customerStatusLabel,
  customerKeys,
  formatDateTimeShort,
  useMyBooking,
} from '@/features/customer';
import { ApiError } from '@/lib/api';
import { useApiQuery } from '@/lib/useApi';

function DetailSkeleton() {
  return (
    <div role="status" aria-label="Loading booking">
      <div className="mb-4 rounded-2xl border border-line bg-card p-4">
        <Skeleton className="h-6 w-48" />
        <Skeleton className="mt-2 h-4 w-36" />
        <Skeleton className="mt-3 h-6 w-24 rounded-full" />
      </div>
      <BookingDetailsSkeleton />
      <Skeleton className="mt-4 h-12 w-full rounded-[14px]" />
    </div>
  );
}

/** One booking: details, cancel / reschedule (while the policy allows), book again, review after the visit. */
export default function BookingDetailPage() {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const booking = useMyBooking(id, Boolean(id));
  const slug = booking.data?.salonSlug ?? '';
  // salon phone / address / booking window; only once we know the slug (the page works without it)
  const salon = useApiQuery<SalonDetail>(customerKeys.salon(slug), `/salons/${encodeURIComponent(slug)}`, {
    enabled: Boolean(slug),
    retry: false,
  });
  const [rescheduleOpen, setRescheduleOpen] = useState(false);
  const [cancelOpen, setCancelOpen] = useState(false);

  const goBack = () => {
    // opened from a link (no history in this tab) → go to the list instead of leaving the app
    const historyIdx = (window.history.state as { idx?: number } | null)?.idx ?? 0;
    if (location.key === 'default' || historyIdx === 0) void navigate('/bookings', { replace: true });
    else void navigate(-1);
  };

  const header = <PageHeader title="Booking" onBack={goBack} />;

  if (booking.isPending) {
    return (
      <Page>
        {header}
        <DetailSkeleton />
      </Page>
    );
  }

  if (booking.isError) {
    const notFound = booking.error instanceof ApiError && (booking.error.status === 404 || booking.error.status === 400);
    return (
      <Page>
        {header}
        {notFound ? (
          <EmptyState
            icon={<CalendarX />}
            title="We couldn't find this booking"
            text="It may have been made with another phone number."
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
  const active = b.status === 'pending' || b.status === 'confirmed';
  const canChange = active && b.canCustomerChange;
  const ended = cancellationNote(b);
  const salonPhone = salon.data?.phone ?? null;
  const address = salon.data ? [salon.data.address.line1, salon.data.address.area].filter(Boolean).join(', ') : null;
  const again = bookUrl(b.salonSlug, {
    serviceIds: b.items.map((i) => i.serviceId),
    stylistId: b.anyStylistRequested ? 'any' : b.stylistId,
  });

  return (
    <Page>
      {header}

      <div className="flex flex-col gap-4 md:grid md:grid-cols-[minmax(0,1fr)_minmax(0,20rem)] md:items-start md:gap-6">
        <div className="flex flex-col gap-4">
          <Card padding="lg">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <Link
                  to={`/salons/${b.salonSlug}`}
                  className="text-xl leading-tight font-bold text-ink underline-offset-4 hover:underline"
                >
                  {b.salonName}
                </Link>
                {address && <p className="mt-1 text-sm text-muted">{address}</p>}
              </div>
              <StatusTag status={b.status} source={b.source} label={customerStatusLabel(b.status)} className="mt-1" />
            </div>
            {b.status === 'pending' && (
              <p className="mt-3 rounded-xl bg-pending-bg px-3 py-2.5 text-sm text-pending-fg">
                Waiting for the salon to approve.
                {b.pendingExpiresAt && (
                  <> If they haven't replied by {formatDateTimeShort(b.pendingExpiresAt, b.timezone)}, the request ends on its own.</>
                )}
              </p>
            )}
            {ended && (
              <p className="mt-3 rounded-xl bg-ended-bg px-3 py-2.5 text-sm text-ended-fg">
                {ended}
                {b.cancellation && <> · {formatDateTimeShort(b.cancellation.at, b.timezone)}</>}
              </p>
            )}
          </Card>

          <BookingDetailsCard booking={b} />

          {b.status === 'completed' &&
            (b.reviewed ? (
              <Card className="flex items-center gap-3">
                <CircleCheck aria-hidden="true" className="size-5 shrink-0 text-success" />
                <p className="text-[15px] text-ink">You reviewed this visit. Thank you!</p>
              </Card>
            ) : (
              <ReviewForm bookingId={b.id} />
            ))}
        </div>

        <aside className="flex flex-col gap-3" aria-label="Actions">
          {canChange && (
            <>
              <Card padding="md" className="bg-white">
                <h2 className="text-sm font-semibold text-ink">Cancellation policy</h2>
                <p className="mt-0.5 text-sm text-muted">
                  Free cancellation until {formatDateTimeShort(b.changeDeadline, b.timezone)}.
                </p>
              </Card>
              <div className="grid grid-cols-2 gap-3 md:grid-cols-1">
                <Button variant="secondary" size="md" onClick={() => setRescheduleOpen(true)}>
                  Reschedule
                </Button>
                <Button variant="outline" size="md" onClick={() => setCancelOpen(true)}>
                  Cancel booking
                </Button>
              </div>
            </>
          )}

          {active && !b.canCustomerChange && (
            <Card padding="md">
              <p className="text-sm text-muted">It's too close to the appointment to change it online. Please call the salon.</p>
              {salonPhone && (
                <Button asChild variant="outline" size="md" block className="mt-3">
                  <a href={`tel:${salonPhone}`}>
                    <Phone aria-hidden="true" />
                    Call {formatIndianPhone(salonPhone)}
                  </a>
                </Button>
              )}
            </Card>
          )}

          <Button asChild variant={active ? 'outline' : 'primary'} size="md" block>
            <Link to={again}>Book again</Link>
          </Button>
        </aside>
      </div>

      {canChange && (
        <>
          <RescheduleSheet
            booking={b}
            open={rescheduleOpen}
            onOpenChange={setRescheduleOpen}
            maxAdvanceDays={salon.data?.maxAdvanceDays ?? 30}
          />
          <CancelSheet booking={b} open={cancelOpen} onOpenChange={setCancelOpen} />
        </>
      )}
    </Page>
  );
}
