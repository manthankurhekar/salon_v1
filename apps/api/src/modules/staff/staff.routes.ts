import {
  createStaffBody,
  salonItemParams,
  salonParams,
  staffLoginBody,
  staffScheduleBody,
  timeOffBody,
  timeOffParams,
  updateStaffBody,
} from '@salonos/shared';
import { ApiRouter } from '../../lib/http';
import { businessOnly, ownerOnly } from '../../middleware/auth';
import { requireSalonAccess } from '../../middleware/salonAccess';
import * as c from './staff.controller';

const tag = 'Staff';
const ownerOrStaff = [...businessOnly, requireSalonAccess('owner', 'staff')];
const owner = [...ownerOnly, requireSalonAccess('owner')];
const base = '/biz/salons/:salonId/staff';

/** Owner staff CRUD, schedule, time off, staff login. Staff logins may only read their own record. */
export const staffRouter = new ApiRouter()
  .route({ method: 'get', path: base, tag, summary: 'List stylists (staff: only themselves)', secure: true, middleware: ownerOrStaff, schemas: { params: salonParams }, handler: c.list })
  .route({ method: 'get', path: `${base}/:id`, tag, summary: 'One stylist (staff: only themselves)', secure: true, middleware: ownerOrStaff, schemas: { params: salonItemParams }, handler: c.get })
  .route({ method: 'post', path: base, tag, summary: 'Add a stylist (linkToMe: the owner also cuts hair)', secure: true, middleware: owner, schemas: { params: salonParams, body: createStaffBody }, status: 201, handler: c.create })
  .route({ method: 'patch', path: `${base}/:id`, tag, summary: 'Edit a stylist (deactivating is refused while they have upcoming bookings)', secure: true, middleware: owner, schemas: { params: salonItemParams, body: updateStaffBody }, handler: c.update })
  .route({ method: 'delete', path: `${base}/:id`, tag, summary: 'Deactivate a stylist', secure: true, middleware: owner, schemas: { params: salonItemParams }, handler: c.remove })
  .route({ method: 'put', path: `${base}/:id/schedule`, tag, summary: 'Weekly hours, offs and breaks (returns clashing bookings)', secure: true, middleware: owner, schemas: { params: salonItemParams, body: staffScheduleBody }, handler: c.schedule })
  .route({ method: 'post', path: `${base}/:id/time-off`, tag, summary: 'Add leave (returns clashing bookings)', secure: true, middleware: owner, schemas: { params: salonItemParams, body: timeOffBody }, handler: c.addTimeOff })
  .route({ method: 'delete', path: `${base}/:id/time-off/:timeOffId`, tag, summary: 'Remove leave', secure: true, middleware: owner, schemas: { params: timeOffParams }, handler: c.removeTimeOff })
  .route({ method: 'post', path: `${base}/:id/login`, tag, summary: 'Create a staff login with a temporary password', secure: true, middleware: owner, schemas: { params: salonItemParams, body: staffLoginBody }, status: 201, handler: c.createLogin });
