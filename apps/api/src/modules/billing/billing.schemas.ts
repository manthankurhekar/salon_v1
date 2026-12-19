import { dateStr } from '@salonos/shared';
import { z } from 'zod';

/** GET /analytics/summary?from&to — salon-local dates, both inclusive. Default: the last 30 days. */
export const analyticsQuery = z.object({
  from: dateStr.optional(),
  to: dateStr.optional(),
});
