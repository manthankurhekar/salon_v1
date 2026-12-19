import { appointmentsListQuery, cancelBody, ownerCreateAppointmentBody, ownerRescheduleBody, salonItemParams, salonParams } from '@salonos/shared';
import { ApiRouter } from '../../lib/http';
import { authenticate, requireRole } from '../../middleware/auth';
import { requireSalonAccess } from '../../middleware/salonAccess';
import * as c from './appointments.biz.controller';

const tag = 'Salon appointments';
const base = '/biz/salons/:salonId/appointments';
const ownerOrStaff = [authenticate, requireRole('owner', 'staff', 'admin'), requireSalonAccess('owner', 'staff')];
const ownerOnly = [authenticate, requireRole('owner', 'admin'), requireSalonAccess('owner')];
const item = { params: salonItemParams };

export const appointmentsBizRouter = new ApiRouter()
  .route({ method: 'get', path: base, tag, summary: 'List (filters: date, status, stylistId, source). Staff see only their own', secure: true, middleware: ownerOrStaff, schemas: { params: salonParams, query: appointmentsListQuery }, handler: c.list })
  .route({ method: 'post', path: base, tag, summary: 'Owner books into an empty calendar space (overrideRules allows outside hours/breaks, never overlaps)', secure: true, middleware: ownerOnly, schemas: { params: salonParams, body: ownerCreateAppointmentBody }, status: 201, handler: c.create })
  .route({ method: 'get', path: `${base}/:id`, tag, summary: 'One booking', secure: true, middleware: ownerOrStaff, schemas: item, handler: c.get })
  .route({ method: 'post', path: `${base}/:id/accept`, tag, summary: 'Approve a pending booking', secure: true, middleware: ownerOnly, schemas: item, handler: c.accept })
  .route({ method: 'post', path: `${base}/:id/reject`, tag, summary: 'Reject a pending booking (frees the slot)', secure: true, middleware: ownerOnly, schemas: { params: salonItemParams, body: cancelBody }, handler: c.reject })
  .route({ method: 'post', path: `${base}/:id/start`, tag, summary: 'Mark in progress', secure: true, middleware: ownerOrStaff, schemas: item, handler: c.start })
  .route({ method: 'post', path: `${base}/:id/complete`, tag, summary: 'Mark completed (frees any remaining time)', secure: true, middleware: ownerOrStaff, schemas: item, handler: c.complete })
  .route({ method: 'post', path: `${base}/:id/no-show`, tag, summary: 'Mark no-show (frees any remaining time)', secure: true, middleware: ownerOrStaff, schemas: item, handler: c.noShow })
  .route({ method: 'post', path: `${base}/:id/cancel`, tag, summary: 'Cancel (owner can always cancel)', secure: true, middleware: ownerOnly, schemas: { params: salonItemParams, body: cancelBody }, handler: c.cancel })
  .route({ method: 'post', path: `${base}/:id/reschedule`, tag, summary: 'Move to another time/stylist (owner only)', secure: true, middleware: ownerOnly, schemas: { params: salonItemParams, body: ownerRescheduleBody }, handler: c.reschedule });
