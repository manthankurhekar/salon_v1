import { cancelBody, createBookingBody, idParams, myBookingsQuery, rescheduleBody } from '@salonos/shared';
import { ApiRouter } from '../../lib/http';
import { customerOnly } from '../../middleware/auth';
import { bookingLimiter } from '../../middleware/rateLimit';
import * as c from './bookings.controller';

const tag = 'Customer bookings';
export const bookingsRouter = new ApiRouter()
  .route({
    method: 'post',
    path: '/bookings',
    tag,
    summary: 'Book (header Idempotency-Key recommended). 201 new, 200 when the key matched an earlier booking, 409 SLOT_TAKEN',
    secure: true,
    middleware: [...customerOnly, bookingLimiter],
    schemas: { body: createBookingBody },
    status: 201,
    handler: c.create,
  })
  .route({ method: 'get', path: '/me/bookings', tag, summary: 'My upcoming or past bookings', secure: true, middleware: customerOnly, schemas: { query: myBookingsQuery }, handler: c.list })
  .route({ method: 'get', path: '/me/bookings/:id', tag, summary: 'One of my bookings', secure: true, middleware: customerOnly, schemas: { params: idParams }, handler: c.get })
  .route({ method: 'post', path: '/me/bookings/:id/cancel', tag, summary: 'Cancel (until the cancellation window)', secure: true, middleware: customerOnly, schemas: { params: idParams, body: cancelBody }, handler: c.cancel })
  .route({ method: 'post', path: '/me/bookings/:id/reschedule', tag, summary: 'Move to another time (until the cancellation window)', secure: true, middleware: customerOnly, schemas: { params: idParams, body: rescheduleBody }, handler: c.reschedule });
