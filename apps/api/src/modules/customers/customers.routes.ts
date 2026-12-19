import { customersListQuery, salonItemParams, salonParams, updateCustomerBody } from '@salonos/shared';
import { ApiRouter } from '../../lib/http';
import { ownerOnly } from '../../middleware/auth';
import { requireSalonAccess } from '../../middleware/salonAccess';
import * as c from './customers.controller';

/** Salon client list (owner only; checked in the database for this salon). */
const tag = 'Customers';
const middleware = [...ownerOnly, requireSalonAccess('owner')];

export const customersRouter = new ApiRouter()
  .route({
    method: 'get',
    path: '/biz/salons/:salonId/customers',
    tag,
    summary: 'Client list, newest visit first; q searches name or phone',
    secure: true,
    middleware,
    schemas: { params: salonParams, query: customersListQuery },
    handler: c.list,
  })
  .route({
    method: 'get',
    path: '/biz/salons/:salonId/customers/:id',
    tag,
    summary: 'One client with their latest 50 visits',
    secure: true,
    middleware,
    schemas: { params: salonItemParams },
    handler: c.detail,
  })
  .route({
    method: 'patch',
    path: '/biz/salons/:salonId/customers/:id',
    tag,
    summary: "Change a client's name or notes",
    secure: true,
    middleware,
    schemas: { params: salonItemParams, body: updateCustomerBody },
    handler: c.update,
  });
