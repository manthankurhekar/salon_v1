import { isValidDateStr, todayIn, type CalendarDTO } from '@salonos/shared';
import { CalendarOff, Users } from 'lucide-react';
import { Link, useNavigate, useSearchParams } from 'react-router';
import { Button, EmptyState, ErrorState, Page, PillTabs, Skeleton, toast } from '@/components/ui';
import { DateNav } from '@/features/biz-ops/DateNav';
import { DayTimeline, type EmptyTap } from '@/features/biz-ops/DayTimeline';
import { timelineRange } from '@/features/biz-ops/logic';
import { bizKeys, useBizContext, useIsWide, useSalonTimezone } from '@/features/biz-ops/queries';
import { useNow } from '@/features/biz-ops/useNow';
import { useApiQuery } from '@/lib/useApi';

/** Day view. Phone: one stylist at a time (pill tabs). Wide screens: every stylist side by side. */
export default function CalendarPage() {
  const { salonId, isOwner } = useBizContext();
  const tz = useSalonTimezone(salonId);
  const [params, setParams] = useSearchParams();
  const navigate = useNavigate();
  const wide = useIsWide();
  // re-render every minute so the "now" line moves
  const now = useNow(60_000);

  const today = todayIn(tz, now);
  const dateParam = params.get('date');
  const date = dateParam && isValidDateStr(dateParam) ? dateParam : today;

  const cal = useApiQuery<CalendarDTO>(bizKeys.calendar(salonId, date), `/biz/salons/${salonId}/calendar`, {
    query: { date },
    enabled: Boolean(salonId),
    staleTime: 10_000,
    refetchInterval: 60_000,
    // keep the old day on screen (dimmed) while the next one loads
    placeholderData: (prev) => prev,
  });

  const setParam = (key: string, value: string | null) => {
    const next = new URLSearchParams(params);
    if (value === null) next.delete(key);
    else next.set(key, value);
    setParams(next, { replace: true });
  };

  const onEmptyTap = (tap: EmptyTap) => {
    if (tap.past) {
      toast.info('That time has already passed. Tap a later time.');
      return;
    }
    const q = new URLSearchParams({ stylistId: tap.stylistId, startAt: tap.startAt });
    if (tap.override) q.set('override', '1');
    void navigate(`/biz/appointments/new?${q.toString()}`);
  };

  const stylists = cal.data?.stylists ?? [];
  const selectedParam = params.get('stylist');
  const selected = stylists.find((s) => s.stylistId === selectedParam) ?? stylists[0];
  const multi = isOwner && stylists.length > 1;
  const columns = wide || !multi ? stylists : selected ? [selected] : [];

  return (
    <Page width="wide" className="pb-28">
      <header className="mb-4 flex items-center justify-between gap-3">
        <h1 className="text-2xl leading-tight font-bold tracking-tight text-ink">Calendar</h1>
        <div className="flex gap-2">
          {isOwner && (
            <Button asChild variant="outline" size="sm" className="hidden md:inline-flex">
              <Link to={`/biz/appointments/new?date=${date}`}>New booking</Link>
            </Button>
          )}
          <Button variant="secondary" size="sm" onClick={() => setParam('date', null)} disabled={date === today}>
            Today
          </Button>
        </div>
      </header>

      <DateNav date={date} onChange={(d) => setParam('date', d === today ? null : d)} className="mb-4" />

      {cal.isPending ? (
        <CalendarSkeleton tabs={isOwner && !wide} />
      ) : cal.isError ? (
        <ErrorState error={cal.error} onRetry={() => void cal.refetch()} retrying={cal.isFetching} />
      ) : stylists.length === 0 ? (
        <EmptyState
          icon={<Users />}
          title="No stylists yet"
          text={isOwner ? 'Add your team to see their day here.' : 'Ask the owner to set up your schedule.'}
          action={
            isOwner ? (
              <Button asChild size="md">
                <Link to="/biz/staff">Add a stylist</Link>
              </Button>
            ) : undefined
          }
        />
      ) : (
        <>
          {multi && !wide && (
            <PillTabs
              aria-label="Stylist"
              fill
              className="mb-4"
              items={stylists.map((s) => ({ value: s.stylistId, label: s.name }))}
              value={selected?.stylistId ?? ''}
              onChange={(id) => setParam('stylist', id)}
            />
          )}
          {cal.data.closedReason && (
            <div className="mb-3 flex items-center gap-2 rounded-xl bg-beige px-4 py-3 text-sm text-ink">
              <CalendarOff className="size-4 shrink-0" aria-hidden="true" />
              {cal.data.closedReason === 'holiday' ? 'The salon is closed for a holiday on this day.' : 'The salon is closed on this day.'}
            </div>
          )}
          <div className={cal.isFetching && cal.isPlaceholderData ? 'opacity-60' : undefined}>
            <DayTimeline
              cal={cal.data}
              stylists={columns}
              range={timelineRange(cal.data)}
              showHeaders={wide && columns.length > 1}
              now={now}
              onEmptyTap={isOwner ? onEmptyTap : undefined}
            />
          </div>
          <p className="mt-3 text-sm text-muted">
            {isOwner ? 'Empty space is free time. Tap it to add a booking.' : 'Tap a booking to start or finish it.'}
          </p>
        </>
      )}

      {isOwner && (
        <Button
          asChild
          size="md"
          className="fixed right-5 bottom-[calc(var(--bottom-nav-h)_+_1rem)] z-30 rounded-full px-6 shadow-[0_8px_24px_rgba(43,42,40,0.18)] md:right-8"
        >
          <Link to="/biz/walkins/new">+ Walk-in</Link>
        </Button>
      )}
    </Page>
  );
}

function CalendarSkeleton({ tabs }: { tabs: boolean }) {
  return (
    <div role="status" aria-label="Loading calendar">
      {tabs && (
        <div className="mb-4 flex gap-2">
          <Skeleton className="h-12 flex-1 rounded-full" />
          <Skeleton className="h-12 flex-1 rounded-full" />
          <Skeleton className="h-12 flex-1 rounded-full" />
        </div>
      )}
      <div className="flex gap-2">
        <div className="w-12 space-y-16 pt-1">
          {[0, 1, 2, 3, 4].map((i) => (
            <Skeleton key={i} className="h-3 w-10" />
          ))}
        </div>
        <Skeleton className="h-[480px] flex-1 rounded-xl" />
      </div>
    </div>
  );
}
