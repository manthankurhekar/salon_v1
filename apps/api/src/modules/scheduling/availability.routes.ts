import { availabilityDatesQuery, availabilityQuery, slugParams } from '@salonos/shared';
import { ApiRouter, type Ctx } from '../../lib/http';
import { optionalAuth } from '../../middleware/auth';
import { getAvailability, getAvailabilityDates } from './availability.service';

const tag = 'Availability';
export const availabilityRouter = new ApiRouter()
  .route({
    method: 'get',
    path: '/salons/:slug/availability/dates',
    tag,
    summary: 'Which days in the date strip have any free time',
    middleware: [optionalAuth],
    schemas: { params: slugParams, query: availabilityDatesQuery },
    handler: ({ params, query, auth }: Ctx<{ params: typeof slugParams; query: typeof availabilityDatesQuery }>) =>
      getAvailabilityDates(params.slug, query, auth?.role === 'customer' ? auth.userId : null),
  })
  .route({
    method: 'get',
    path: '/salons/:slug/availability',
    tag,
    summary: 'Time grid for a day: available and struck-out start times',
    middleware: [optionalAuth],
    schemas: { params: slugParams, query: availabilityQuery },
    handler: ({ params, query, auth }: Ctx<{ params: typeof slugParams; query: typeof availabilityQuery }>) =>
      getAvailability(params.slug, query, auth?.role === 'customer' ? auth.userId : null),
  });
