import { CalendarDays, History } from 'lucide-react';
import { Link, useSearchParams } from 'react-router';
import { Button, EmptyState, ErrorState, Page, PageHeader, PillTabs } from '@/components/ui';
import { BookingCard, BookingCardSkeleton, useMyBookings } from '@/features/customer';

type Scope = 'upcoming' | 'past';

const TABS = [
  { value: 'upcoming', label: 'Upcoming' },
  { value: 'past', label: 'Past' },
] as const;

/** "My bookings": Upcoming / Past tabs (the tab is kept in ?tab=). */
export default function MyBookingsPage() {
  const [params, setParams] = useSearchParams();
  const scope: Scope = params.get('tab') === 'past' ? 'past' : 'upcoming';
  const bookings = useMyBookings(scope);

  const setScope = (next: Scope) => {
    setParams(
      (prev) => {
        const p = new URLSearchParams(prev);
        if (next === 'upcoming') p.delete('tab');
        else p.set('tab', next);
        return p;
      },
      { replace: true },
    );
  };

  return (
    <Page>
      <PageHeader title="My bookings" back={false} />
      <PillTabs aria-label="Which bookings" items={TABS} value={scope} onChange={setScope} className="mb-5" />

      {bookings.isPending ? (
        <div role="status" aria-label="Loading bookings" className="grid gap-3 md:grid-cols-2">
          <BookingCardSkeleton />
          <BookingCardSkeleton />
          <BookingCardSkeleton />
        </div>
      ) : bookings.isError ? (
        <ErrorState error={bookings.error} onRetry={() => void bookings.refetch()} retrying={bookings.isFetching} />
      ) : bookings.data.length === 0 ? (
        scope === 'upcoming' ? (
          <EmptyState
            icon={<CalendarDays />}
            title="No upcoming bookings"
            text="Find a salon near you and book a time that suits you."
            action={
              <Button asChild size="md">
                <Link to="/">Find a salon</Link>
              </Button>
            }
          />
        ) : (
          <EmptyState icon={<History />} title="No past bookings" text="Visits you've had and bookings you cancelled show up here." />
        )
      ) : (
        <ul className="grid gap-3 md:grid-cols-2">
          {bookings.data.map((b) => (
            <li key={b.id}>
              <BookingCard booking={b} />
            </li>
          ))}
        </ul>
      )}
    </Page>
  );
}
