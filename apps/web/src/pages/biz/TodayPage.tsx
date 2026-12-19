import { formatDateShort, type DashboardDTO } from '@salonos/shared';
import { CalendarCheck } from 'lucide-react';
import { Link } from 'react-router';
import { Avatar, Button, Card, EmptyState, ErrorState, Page, Price, Skeleton, StatCard } from '@/components/ui';
import { AppointmentRow } from '@/features/biz-ops/AppointmentRow';
import { firstName, greetingFor } from '@/features/biz-ops/logic';
import { PendingCard } from '@/features/biz-ops/PendingCard';
import { bizKeys, useBizContext } from '@/features/biz-ops/queries';
import { useApiQuery } from '@/lib/useApi';

/** Owner/staff home: greeting, revenue, counts, bookings waiting for approval, what's next today. */
export default function TodayPage() {
  const { user, salonId, isOwner } = useBizContext();
  const dash = useApiQuery<DashboardDTO>(bizKeys.dashboard(salonId, null), `/biz/salons/${salonId}/dashboard`, {
    enabled: Boolean(salonId),
    staleTime: 15_000,
    refetchInterval: 60_000,
  });
  const d = dash.data;
  const name = user ? firstName(user.name) : '';

  return (
    <Page width="wide">
      <header className="mb-4 flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-2xl leading-tight font-bold tracking-tight text-ink">
            {d ? greetingFor(new Date(), d.timezone) : 'Hello'}
            {name && `, ${name}`}
          </h1>
          {d ? (
            <p className="mt-1 truncate text-[15px] text-muted">
              {formatDateShort(d.date)} · {d.salonName}
            </p>
          ) : (
            <Skeleton className="mt-2 h-4 w-44" />
          )}
        </div>
        {user && <Avatar name={user.name} size="lg" />}
      </header>

      {isOwner && (
        <Button asChild block className="mb-4 md:w-auto md:min-w-56">
          <Link to="/biz/walkins/new">+ Add walk-in</Link>
        </Button>
      )}

      {dash.isPending ? (
        <TodaySkeleton />
      ) : dash.isError ? (
        <ErrorState error={dash.error} onRetry={() => void dash.refetch()} retrying={dash.isFetching} />
      ) : (
        <TodayBody d={dash.data} salonId={salonId} isOwner={isOwner} />
      )}
    </Page>
  );
}

function TodayBody({ d, salonId, isOwner }: { d: DashboardDTO; salonId: string; isOwner: boolean }) {
  return (
        <>
          <section aria-label="Today's numbers" className="space-y-3">
            <StatCard
              layout="inline"
              label={isOwner ? "Today's revenue" : 'Your revenue today'}
              hint="From completed bookings"
              value={<Price paise={d.revenuePaise} />}
            />
            <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
              <StatCard label="Appointments" value={d.counts.appointments} />
              <StatCard label="Walk-ins" value={d.counts.walkins} />
              <StatCard label="Completed" value={d.counts.completed} />
              <StatCard label="Pending" value={d.counts.pending} />
            </div>
          </section>

          <div className="mt-4 grid grid-cols-1 gap-4 md:mt-6 md:grid-cols-2 md:items-start md:gap-6">
            {d.pending.length > 0 && (
              <section aria-label="Needs approval" className="space-y-3">
                <h2 className="sr-only">Needs approval</h2>
                {d.pending.map((a) => (
                  <PendingCard key={a.id} appt={a} salonId={salonId} canDecide={isOwner} />
                ))}
              </section>
            )}

            <Card padding="none" className={d.pending.length === 0 ? 'md:col-span-2' : undefined}>
              <h2 className="px-4 pt-4 pb-3 text-lg font-semibold tracking-tight text-ink">Upcoming</h2>
              {d.upcoming.length > 0 ? (
                <div className="divide-y divide-line border-t border-line">
                  {d.upcoming.map((a) => (
                    <AppointmentRow key={a.id} appt={a} />
                  ))}
                </div>
              ) : (
                <div className="px-4 pb-4">
                  <EmptyState
                    icon={<CalendarCheck />}
                    title="Nothing else booked for today"
                    text={isOwner ? 'New bookings and walk-ins will show up here.' : 'Your next bookings will show up here.'}
                    action={
                      <Button asChild variant="outline" size="md">
                        <Link to="/biz/calendar">Open calendar</Link>
                      </Button>
                    }
                  />
                </div>
              )}
            </Card>
          </div>
        </>
  );
}

function TodaySkeleton() {
  return (
    <div role="status" aria-label="Loading today">
      <Skeleton className="h-16 w-full rounded-2xl" />
      <div className="mt-3 grid grid-cols-2 gap-3 md:grid-cols-4">
        {[0, 1, 2, 3].map((i) => (
          <Skeleton key={i} className="h-[76px] rounded-2xl" />
        ))}
      </div>
      <Skeleton className="mt-4 h-40 w-full rounded-2xl" />
      <Skeleton className="mt-4 h-56 w-full rounded-2xl" />
    </div>
  );
}
