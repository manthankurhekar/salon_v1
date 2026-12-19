import { addDaysToDate, daysBetween, todayIn, zonedToUtc, type AnalyticsSummaryDTO } from '@salonos/shared';
import { clock } from '../../lib/clock';
import { Errors } from '../../lib/errors';
import { oid } from '../../lib/ids';
import { Appointment } from '../appointments/appointment.model';

export const DEFAULT_RANGE_DAYS = 30;
export const MAX_RANGE_DAYS = 366;
const TOP_SERVICES = 10;

interface Facets {
  totals: Array<{ revenue: number; count: number; online: number }>;
  byDay: Array<{ _id: string; revenue: number; count: number }>;
  byHour: Array<{ _id: number; count: number }>;
  services: Array<{ _id: string; count: number; revenue: number }>;
}

/**
 * Premium analytics for one salon over salon-local days [from, to] (both inclusive; default the last 30 days
 * ending today). Counts COMPLETED appointments only, by their start time. Revenue = appointment totalPaise.
 */
export async function analyticsSummary(salonId: string, timezone: string, query: { from?: string; to?: string }): Promise<AnalyticsSummaryDTO> {
  const to = query.to ?? todayIn(timezone, clock.now());
  const from = query.from ?? addDaysToDate(to, -(DEFAULT_RANGE_DAYS - 1));
  if (from > to) throw Errors.badRequest('from must be on or before to');
  const days = daysBetween(from, to) + 1;
  if (days > MAX_RANGE_DAYS) throw Errors.badRequest(`Pick a range of at most ${MAX_RANGE_DAYS} days`);

  const start = zonedToUtc(from, '00:00', timezone);
  const end = zonedToUtc(addDaysToDate(to, 1), '00:00', timezone);
  const [facets] = await Appointment.aggregate<Facets>([
    { $match: { salonId: oid(salonId), status: 'completed', startAt: { $gte: start, $lt: end } } },
    {
      $facet: {
        totals: [
          {
            $group: {
              _id: null,
              revenue: { $sum: '$totalPaise' },
              count: { $sum: 1 },
              online: { $sum: { $cond: [{ $eq: ['$source', 'online'] }, 1, 0] } },
            },
          },
        ],
        byDay: [
          {
            $group: {
              _id: { $dateToString: { date: '$startAt', format: '%Y-%m-%d', timezone } },
              revenue: { $sum: '$totalPaise' },
              count: { $sum: 1 },
            },
          },
        ],
        byHour: [{ $group: { _id: { $hour: { date: '$startAt', timezone } }, count: { $sum: 1 } } }],
        services: [
          { $unwind: '$items' },
          { $group: { _id: '$items.name', count: { $sum: 1 }, revenue: { $sum: '$items.pricePaise' } } },
          { $sort: { count: -1, revenue: -1, _id: 1 } },
          { $limit: TOP_SERVICES },
        ],
      },
    },
  ]);

  const totals = facets?.totals[0] ?? { revenue: 0, count: 0, online: 0 };
  const perDay = new Map((facets?.byDay ?? []).map((d) => [d._id, d]));
  const revenueByDay: AnalyticsSummaryDTO['revenueByDay'] = [];
  for (let i = 0; i < days; i++) {
    const date = addDaysToDate(from, i);
    const d = perDay.get(date);
    revenueByDay.push({ date, revenuePaise: d?.revenue ?? 0, count: d?.count ?? 0 });
  }

  return {
    from,
    to,
    revenuePaise: totals.revenue,
    completedCount: totals.count,
    onlineSharePct: totals.count ? Math.round((totals.online / totals.count) * 1000) / 10 : 0,
    revenueByDay,
    topServices: (facets?.services ?? []).map((s) => ({ name: s._id ?? '', count: s.count, revenuePaise: s.revenue })),
    busiestHours: (facets?.byHour ?? [])
      .map((h) => ({ hour: h._id, count: h.count }))
      .sort((a, b) => b.count - a.count || a.hour - b.hour),
  };
}
