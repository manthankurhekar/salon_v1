import { createSalonBody, holidayBody, holidayParams, salonHoursBody, salonParams, updateSalonBody } from '@salonos/shared';
import { ApiRouter } from '../../lib/http';
import { authenticate, businessOnly, ownerOnly, requireRole } from '../../middleware/auth';
import { requireSalonAccess } from '../../middleware/salonAccess';
import * as c from './salons.biz.controller';

const tag = 'Salon setup';
const owner = [...ownerOnly, requireSalonAccess('owner')];
const ownerOrStaff = [...businessOnly, requireSalonAccess('owner', 'staff')];

/** Owner salon setup: create, get, update, hours, holidays, publish. Access is checked in the database. */
export const salonsBizRouter = new ApiRouter()
  // Only a real owner account registers a salon (an admin would end up owning it).
  .route({ method: 'post', path: '/biz/salons', tag, summary: 'Register the salon (draft); returns a fresh access token', secure: true, middleware: [authenticate, requireRole('owner')], schemas: { body: createSalonBody }, status: 201, handler: c.create })
  .route({ method: 'get', path: '/biz/salons/:salonId', tag, summary: 'Salon profile, settings and publish checklist', secure: true, middleware: ownerOrStaff, schemas: { params: salonParams }, handler: c.get })
  .route({ method: 'patch', path: '/biz/salons/:salonId', tag, summary: 'Update profile, address, location, settings', secure: true, middleware: owner, schemas: { params: salonParams, body: updateSalonBody }, handler: c.update })
  .route({ method: 'put', path: '/biz/salons/:salonId/hours', tag, summary: 'Set weekly opening hours (returns clashing bookings)', secure: true, middleware: owner, schemas: { params: salonParams, body: salonHoursBody }, handler: c.setHours })
  .route({ method: 'post', path: '/biz/salons/:salonId/holidays', tag, summary: 'Add a holiday (returns clashing bookings)', secure: true, middleware: owner, schemas: { params: salonParams, body: holidayBody }, handler: c.addHoliday })
  .route({ method: 'delete', path: '/biz/salons/:salonId/holidays/:date', tag, summary: 'Remove a holiday', secure: true, middleware: owner, schemas: { params: holidayParams }, handler: c.removeHoliday })
  .route({ method: 'post', path: '/biz/salons/:salonId/publish', tag, summary: 'Go live (needs hours, location, a service and a stylist)', secure: true, middleware: owner, schemas: { params: salonParams }, handler: c.publish });
