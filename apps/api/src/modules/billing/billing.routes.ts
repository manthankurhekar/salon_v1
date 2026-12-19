import { addPaymentBody, createInvoiceBody, invoicesListQuery, salonItemParams, salonParams } from '@salonos/shared';
import { ApiRouter } from '../../lib/http';
import { ownerOnly } from '../../middleware/auth';
import { requireSalonAccess } from '../../middleware/salonAccess';
import { requireFeature } from '../business/features';
import * as c from './billing.controller';
import { analyticsQuery } from './billing.schemas';

/** Invoices, dummy payments and premium analytics (owner only; checked in the database for this salon). */
const tag = 'Billing';
const middleware = [...ownerOnly, requireSalonAccess('owner')];
const secure = true;

export const billingRouter = new ApiRouter()
  .route({
    method: 'post',
    path: '/biz/salons/:salonId/invoices',
    tag,
    summary: 'Bill a booking (201), or get its existing invoice (200)',
    secure,
    middleware,
    schemas: { params: salonParams, body: createInvoiceBody },
    status: 201,
    handler: c.createInvoice,
  })
  .route({
    method: 'get',
    path: '/biz/salons/:salonId/invoices',
    tag,
    summary: 'Invoices, newest first (date = salon-local day created)',
    secure,
    middleware,
    schemas: { params: salonParams, query: invoicesListQuery },
    handler: c.listInvoices,
  })
  .route({
    method: 'get',
    path: '/biz/salons/:salonId/invoices/:id',
    tag,
    summary: 'One invoice',
    secure,
    middleware,
    schemas: { params: salonItemParams },
    handler: c.getInvoice,
  })
  .route({
    method: 'post',
    path: '/biz/salons/:salonId/invoices/:id/payments',
    tag,
    summary: 'Record a payment (cash/UPI/card) or charge online (dummy provider)',
    secure,
    middleware,
    schemas: { params: salonItemParams, body: addPaymentBody },
    handler: c.addPayment,
  })
  .route({
    method: 'post',
    path: '/biz/salons/:salonId/invoices/:id/void',
    tag,
    summary: 'Void an invoice that has no payments',
    secure,
    middleware,
    schemas: { params: salonItemParams },
    handler: c.voidInvoice,
  })
  .route({
    method: 'get',
    path: '/biz/salons/:salonId/analytics/summary',
    tag: 'Analytics',
    summary: 'Premium analytics: revenue, top services, busiest hours (paid plan feature)',
    secure,
    middleware: [...middleware, requireFeature('premiumAnalytics')],
    schemas: { params: salonParams, query: analyticsQuery },
    handler: c.summary,
  });
