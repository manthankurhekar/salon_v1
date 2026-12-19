import { createServiceBody, salonItemParams, salonParams, updateServiceBody } from '@salonos/shared';
import { ApiRouter } from '../../lib/http';
import { businessOnly, ownerOnly } from '../../middleware/auth';
import { requireSalonAccess } from '../../middleware/salonAccess';
import * as c from './services.controller';

const tag = 'Services';
const ownerOrStaff = [...businessOnly, requireSalonAccess('owner', 'staff')];
const owner = [...ownerOnly, requireSalonAccess('owner')];

/** Owner services CRUD (staff may read). Every change refreshes the salon's "From ₹", categories and keywords. */
export const servicesRouter = new ApiRouter()
  .route({ method: 'get', path: '/biz/salons/:salonId/services', tag, summary: 'List services (owner sees hidden ones too)', secure: true, middleware: ownerOrStaff, schemas: { params: salonParams }, handler: c.list })
  .route({ method: 'post', path: '/biz/salons/:salonId/services', tag, summary: 'Add a service', secure: true, middleware: owner, schemas: { params: salonParams, body: createServiceBody }, status: 201, handler: c.create })
  .route({ method: 'patch', path: '/biz/salons/:salonId/services/:id', tag, summary: 'Edit a service (active:false hides it)', secure: true, middleware: owner, schemas: { params: salonItemParams, body: updateServiceBody }, handler: c.update })
  .route({ method: 'delete', path: '/biz/salons/:salonId/services/:id', tag, summary: 'Hide a service (old bookings keep pointing to it)', secure: true, middleware: owner, schemas: { params: salonItemParams }, handler: c.remove });
