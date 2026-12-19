import type { addPaymentBody, createInvoiceBody, invoicesListQuery, salonItemParams, salonParams } from '@salonos/shared';
import type { Ctx } from '../../lib/http';
import { analyticsSummary } from './analytics.service';
import type { analyticsQuery } from './billing.schemas';
import * as svc from './billing.service';

/** 201 with a new invoice, or 200 with the booking's existing (non-void) invoice. */
export const createInvoice = async ({ salon, body, res }: Ctx<{ params: typeof salonParams; body: typeof createInvoiceBody }>) => {
  const r = await svc.createInvoice(salon!.salonId, body.appointmentId);
  if (!r.created) {
    res.status(200).json(r.invoice);
    return undefined;
  }
  return r.invoice;
};

export const listInvoices = ({ salon, query }: Ctx<{ params: typeof salonParams; query: typeof invoicesListQuery }>) =>
  svc.listInvoices(salon!.salonId, salon!.timezone, query);

export const getInvoice = ({ salon, params }: Ctx<{ params: typeof salonItemParams }>) => svc.getInvoice(salon!.salonId, params.id);

export const addPayment = ({ salon, params, body }: Ctx<{ params: typeof salonItemParams; body: typeof addPaymentBody }>) =>
  svc.addPayment(salon!.salonId, params.id, body);

export const voidInvoice = ({ salon, params }: Ctx<{ params: typeof salonItemParams }>) => svc.voidInvoice(salon!.salonId, params.id);

export const summary = ({ salon, query }: Ctx<{ params: typeof salonParams; query: typeof analyticsQuery }>) =>
  analyticsSummary(salon!.salonId, salon!.timezone, query);
