import { formatDateShort, formatINR, type AnalyticsSummaryDTO } from '@salonos/shared';
import { ChartNoAxesColumn, Sparkles } from 'lucide-react';
import { useState, type KeyboardEvent } from 'react';
import { Link } from 'react-router';
import { Button, Card, ErrorState, Price, Skeleton } from '@/components/ui';
import { useApiQuery } from '@/lib/useApi';
import { cn } from '@/lib/cn';
import { isPlanError } from './apiErrors';
import { barWidthPct, formatPct, hourLabel } from './billing';

/** Premium analytics for the last 30 days (Pro plan). Free plans see a friendly "Available on Pro" card. */
export function BillingAnalyticsCard({ salonId }: { salonId: string }) {
  const q = useApiQuery<AnalyticsSummaryDTO>(['biz-setup', 'analytics', salonId], `/biz/salons/${salonId}/analytics/summary`);

  if (q.isPending) {
    return (
      <Card className="mb-5" aria-busy="true" aria-label="Loading numbers">
        <Skeleton className="mb-3 h-5 w-32" />
        <div className="mb-4 grid grid-cols-3 gap-3">
          <Skeleton className="h-12" />
          <Skeleton className="h-12" />
          <Skeleton className="h-12" />
        </div>
        <Skeleton className="h-24 w-full" />
      </Card>
    );
  }

  if (q.isError) {
    if (isPlanError(q.error)) {
      return (
        <Card className="mb-5 flex flex-col gap-4 md:flex-row md:items-center">
          <div aria-hidden="true" className="flex size-12 shrink-0 items-center justify-center rounded-full bg-beige text-ink">
            <Sparkles className="size-5" />
          </div>
          <div className="min-w-0 flex-1">
            <h2 className="text-[17px] font-semibold">Sales numbers are on the Pro plan</h2>
            <p className="mt-0.5 text-sm text-muted">
              See revenue by day, your top services and your busiest hours. Invoices and payments below work on every plan.
            </p>
          </div>
          <Button asChild variant="outline" size="md" className="shrink-0">
            <Link to="/biz/settings?tab=plan">See plans</Link>
          </Button>
        </Card>
      );
    }
    return (
      <ErrorState
        className="mb-5"
        title="Couldn't load your numbers"
        error={q.error}
        onRetry={() => void q.refetch()}
        retrying={q.isFetching}
      />
    );
  }

  return <AnalyticsBody data={q.data} />;
}

function AnalyticsBody({ data }: { data: AnalyticsSummaryDTO }) {
  const days = data.revenueByDay;
  const maxDay = Math.max(0, ...days.map((d) => d.revenuePaise));
  const [active, setActive] = useState<number>(days.length - 1);
  const shown = days[active];
  const topServices = data.topServices.slice(0, 5);
  const maxService = Math.max(0, ...topServices.map((s) => s.count));
  const busiest = data.busiestHours.slice(0, 3);

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'ArrowLeft') setActive((i) => Math.max(0, i - 1));
    else if (e.key === 'ArrowRight') setActive((i) => Math.min(days.length - 1, i + 1));
    else return;
    e.preventDefault();
  };

  return (
    <Card padding="none" className="mb-5">
      <div className="flex items-center justify-between gap-3 px-4 pt-4 md:px-5 md:pt-5">
        <h2 className="flex items-center gap-2 text-[17px] font-semibold">
          <ChartNoAxesColumn className="size-[18px] text-muted" aria-hidden="true" /> Last 30 days
        </h2>
        <p className="text-[13px] text-muted">
          {formatDateShort(data.from)} – {formatDateShort(data.to)}
        </p>
      </div>

      <dl className="grid grid-cols-3 gap-3 px-4 pt-3 md:px-5">
        <div className="min-w-0">
          <dt className="text-[13px] text-muted">Revenue</dt>
          <dd className="truncate text-xl font-bold tracking-tight tabular-nums md:text-[26px]">
            <Price paise={data.revenuePaise} />
          </dd>
        </div>
        <div className="min-w-0">
          <dt className="text-[13px] text-muted">Completed</dt>
          <dd className="text-xl font-bold tracking-tight tabular-nums md:text-[26px]">{data.completedCount}</dd>
        </div>
        <div className="min-w-0">
          <dt className="text-[13px] text-muted">Booked online</dt>
          <dd className="text-xl font-bold tracking-tight tabular-nums md:text-[26px]">{formatPct(data.onlineSharePct)}</dd>
        </div>
      </dl>
      <p className="px-4 pt-1 text-xs text-muted md:px-5">Completed bookings only, by booking total.</p>

      <div className="grid gap-5 px-4 pt-4 pb-4 md:grid-cols-[3fr_2fr] md:px-5 md:pb-5">
        <div className="min-w-0">
          <p className="mb-1 text-sm font-medium text-muted">Revenue by day</p>
          <p className="mb-2 min-h-5 text-sm text-ink tabular-nums" aria-live="polite">
            {shown ? (
              <>
                <span className="font-semibold">{formatDateShort(shown.date)}</span> · {formatINR(shown.revenuePaise)} ·{' '}
                {shown.count} {shown.count === 1 ? 'visit' : 'visits'}
              </>
            ) : null}
          </p>
          {maxDay === 0 ? (
            <p className="flex h-24 items-center justify-center rounded-xl bg-bg text-sm text-muted">No completed bookings yet</p>
          ) : (
            <div
              role="group"
              tabIndex={0}
              aria-label="Revenue by day. Use left and right arrow keys to move between days."
              onKeyDown={onKeyDown}
              className="flex h-24 items-end gap-[2px] border-b border-line-strong outline-offset-4"
            >
              {days.map((d, i) => {
                const h = barWidthPct(d.revenuePaise, maxDay);
                return (
                  <div
                    key={d.date}
                    aria-hidden="true"
                    title={`${formatDateShort(d.date)}: ${formatINR(d.revenuePaise)}`}
                    onPointerEnter={() => setActive(i)}
                    onClick={() => setActive(i)}
                    className="flex h-full min-w-0 flex-1 cursor-pointer items-end"
                  >
                    <div
                      className={cn('w-full rounded-t-[4px] transition-colors', i === active ? 'bg-ink' : 'bg-ink/45', h === 0 && 'bg-transparent')}
                      style={{ height: `${h}%` }}
                    />
                  </div>
                );
              })}
            </div>
          )}
          <div className="mt-1 flex justify-between text-xs text-muted" aria-hidden="true">
            <span>{days[0] ? formatDateShort(days[0].date) : ''}</span>
            <span>{days[days.length - 1] ? formatDateShort(days[days.length - 1]!.date) : ''}</span>
          </div>
          <table className="sr-only">
            <caption>Revenue by day</caption>
            <thead>
              <tr>
                <th scope="col">Day</th>
                <th scope="col">Revenue</th>
                <th scope="col">Visits</th>
              </tr>
            </thead>
            <tbody>
              {days.map((d) => (
                <tr key={d.date}>
                  <td>{formatDateShort(d.date)}</td>
                  <td>{formatINR(d.revenuePaise)}</td>
                  <td>{d.count}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <div className="min-w-0">
          <p className="mb-2 text-sm font-medium text-muted">Top services</p>
          {topServices.length === 0 ? (
            <p className="text-sm text-muted">Nothing yet.</p>
          ) : (
            <ul className="flex flex-col gap-2.5">
              {topServices.map((s) => (
                <li key={s.name}>
                  <div className="flex items-baseline justify-between gap-3 text-sm">
                    <span className="min-w-0 truncate font-medium">{s.name}</span>
                    <span className="shrink-0 text-muted tabular-nums">
                      {s.count} · <Price paise={s.revenuePaise} />
                    </span>
                  </div>
                  <div className="mt-1 h-2 rounded-full bg-beige" aria-hidden="true">
                    <div className="h-2 rounded-full bg-ink/70" style={{ width: `${barWidthPct(s.count, maxService)}%` }} />
                  </div>
                </li>
              ))}
            </ul>
          )}
          {busiest.length > 0 && (
            <p className="mt-4 text-sm text-muted">
              Busiest hours: <span className="font-medium text-ink">{busiest.map((b) => hourLabel(b.hour)).join(', ')}</span>
            </p>
          )}
        </div>
      </div>
    </Card>
  );
}
