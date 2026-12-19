import { z } from 'zod';
import { PAYMENT_METHODS } from '../enums';
import { dateStr, objectId, paise } from './common';

export const customersListQuery = z.object({
  q: z.string().trim().max(80).optional(),
  limit: z.coerce.number().int().min(1).max(100).default(30),
  cursor: z.coerce.number().int().min(0).default(0),
});

export const updateCustomerBody = z.strictObject({
  name: z.string().trim().min(1).max(80).optional(),
  notes: z.string().trim().max(1000).optional(),
});

export const createInvoiceBody = z.strictObject({ appointmentId: objectId });

export const invoicesListQuery = z.object({
  date: dateStr.optional(),
  status: z.enum(['draft', 'paid', 'void']).optional(),
});

export const addPaymentBody = z.strictObject({
  method: z.enum(PAYMENT_METHODS),
  amountPaise: paise.refine((n) => n > 0, 'Amount must be more than 0'),
});

export type CreateInvoiceBody = z.input<typeof createInvoiceBody>;
export type AddPaymentBody = z.input<typeof addPaymentBody>;
export type UpdateCustomerBody = z.input<typeof updateCustomerBody>;
