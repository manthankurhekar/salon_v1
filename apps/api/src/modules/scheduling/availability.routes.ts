import { availabilityDatesQuery, availabilityQuery, slugParams } from '@salonos/shared';
import { ApiRouter, type Ctx } from '../../lib/http';
import { getAvailability, getAvailabilityDates } from './availability.service';

const tag = 'Availability';
export const availabilityRouter = new ApiRouter()
  .route({
    method: 'get',
    path: '/salons/:slug/availability/dates',
    tag,
    summary: 'Which days in the date strip have any free time',
    schemas: { params: slugParams, query: availabilityDatesQuery },
    handler: ({ params, query }: Ctx<{ params: typeof slugParams; query: typeof availabilityDatesQuery }>) =>
      getAvailabilityDates(params.slug, query),
  })
  .route({
    method: 'get',
    path: '/salons/:slug/availability',
    tag,
    summary: 'Time grid for a day: available and struck-out start times',
    schemas: { params: slugParams, query: availabilityQuery },
    handler: ({ params, query }: Ctx<{ params: typeof slugParams; query: typeof availabilityQuery }>) => getAvailability(params.slug, query),
  });
