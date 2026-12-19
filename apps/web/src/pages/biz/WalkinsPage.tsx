import { formatDateShort, todayIn, type AppointmentDTO } from '@salonos/shared';
import { DoorOpen } from 'lucide-react';
import { Link } from 'react-router';
import { Button, Card, EmptyState, ErrorState, Page, PageHeader, Skeleton } from '@/components/ui';
import { AppointmentRow } from '@/features/biz-ops/AppointmentRow';
import { bizKeys, useBizContext, useSalonTimezone } from '@/features/biz-ops/queries';
import { useApiQuery } from '@/lib/useApi';

/** Today's walk-ins, newest time last, plus "Add walk-in". */
export default function WalkinsPage() {
  const { salonId } = useBizContext();
  const tz = useSalonTimezone(salonId);
  const date = todayIn(tz);
  const filters = { date, source: 'walkin' };
  const list = useApiQuery<AppointmentDTO[]>(bizKeys.appointments(salonId, filters), `/biz/salons/${salonId}/appointments`, {
    query: filters,
    enabled: Boolean(salonId),
    staleTime: 15_000,
    refetchInterval: 60_000,
  });

  const addButton = (
    <Button asChild size="sm">
      <Link to="/biz/walkins/new">+ Add walk-in</Link>
    </Button>
  );

  return (
    <Page width="default">
      <PageHeader title="Walk-ins" subtitle={`Today · ${formatDateShort(date)}`} back={false} right={addButton} />

      {list.isPending ? (
        <Card padding="none" role="status" aria-label="Loading walk-ins" className="divide-y divide-line">
          {[0, 1, 2].map((i) => (
            <div key={i} className="flex items-center gap-3 px-4 py-4">
              <Skeleton className="h-5 w-16" />
              <div className="flex-1 space-y-2">
                <Skeleton className="h-4 w-32" />
                <Skeleton className="h-3.5 w-44" />
              </div>
              <Skeleton className="h-6 w-16 rounded-full" />
            </div>
          ))}
        </Card>
      ) : list.isError ? (
        <ErrorState error={list.error} onRetry={() => void list.refetch()} retrying={list.isFetching} />
      ) : list.data.length === 0 ? (
        <EmptyState
          icon={<DoorOpen />}
          title="No walk-ins yet today"
          text="When someone walks in, add them here. The stylist is blocked straight away."
          action={
            <Button asChild size="md">
              <Link to="/biz/walkins/new">+ Add walk-in</Link>
            </Button>
          }
        />
      ) : (
        <>
          <p className="mb-2 text-sm text-muted">
            {list.data.length} walk-in{list.data.length === 1 ? '' : 's'} today
          </p>
          <Card padding="none" className="divide-y divide-line overflow-hidden">
            {list.data.map((a) => (
              <AppointmentRow key={a.id} appt={a} />
            ))}
          </Card>
        </>
      )}
    </Page>
  );
}
