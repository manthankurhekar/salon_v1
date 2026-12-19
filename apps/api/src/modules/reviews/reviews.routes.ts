import { idParams, reviewBody } from '@salonos/shared';
import { ApiRouter } from '../../lib/http';
import { customerOnly } from '../../middleware/auth';
import * as c from './reviews.controller';

/** Customer review after a completed visit (own bookings only, once per booking). */
const tag = 'Reviews';

export const reviewsRouter = new ApiRouter().route({
  method: 'post',
  path: '/me/bookings/:id/review',
  tag,
  summary: 'Review a completed visit (once)',
  secure: true,
  middleware: customerOnly,
  schemas: { params: idParams, body: reviewBody },
  status: 201,
  handler: c.create,
});
