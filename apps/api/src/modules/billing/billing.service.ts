import {
  addDaysToDate,
  applyBps,
  DEFAULT_TIMEZONE,
  formatINR,
  utcToZoned,
  zonedToUtc,
  type AppointmentStatus,
  type InvoiceDTO,
  type InvoiceStatus,
  type PaymentMethod,
} from '@salonos/shared';
import { randomUUID } from 'node:crypto';
import { clock } from '../../lib/clock';
import { isDuplicateOn, withTxn } from '../../lib/db';
import { Errors } from '../../lib/errors';
import { oid } from '../../lib/ids';
import { logger } from '../../lib/logger';
import { getPaymentProvider } from '../../providers/payments/payment.provider';
import { Appointment, type AppointmentDoc } from '../appointments/appointment.model';
import { Salon } from '../salons/salon.model';
import { nextSeq } from './counter.model';
import { toInvoiceDTO } from './invoice.mapper';
import { Invoice, type InvoiceDoc } from './invoice.model';

/** Bookings that can be billed. */
const BILLABLE: readonly AppointmentStatus[] = ['confirmed', 'in_progress', 'completed'];
/** Safety cap for one invoice list (one salon, usually one day). */
const LIST_LIMIT = 500;
const INVOICE_APPT_INDEX = 'uniq_invoice_appointment';

/** "LUX-2026-0007" */
export function formatInvoiceNumber(prefix: string, year: string, seq: number): string {
  return `${prefix}-${year}-${String(seq).padStart(4, '0')}`;
}

/** Money for an invoice: tax = GST on (subtotal − discount); total = subtotal − discount + tax. */
export function invoiceTotals(itemPrices: number[], discountPaise: number, gstRateBps: number) {
  const subtotalPaise = itemPrices.reduce((s, p) => s + p, 0);
  const discount = Math.min(Math.max(discountPaise, 0), subtotalPaise);
  const taxPaise = applyBps(subtotalPaise - discount, gstRateBps);
  return { subtotalPaise, discountPaise: discount, taxPaise, totalPaise: subtotalPaise - discount + taxPaise };
}

async function findNonVoid(salonId: string, appointmentId: string): Promise<InvoiceDoc | null> {
  return (await Invoice.findOne({ salonId, appointmentId, status: { $ne: 'void' } }).lean()) as InvoiceDoc | null;
}

/**
 * Bills a booking. If the booking already has a non-void invoice, that one is returned (created: false).
 * One transaction: next invoice number from the per-salon-per-year counter, the invoice, appointment.invoiceId.
 */
export async function createInvoice(salonId: string, appointmentId: string): Promise<{ invoice: InvoiceDTO; created: boolean }> {
  try {
    const r = await withTxn(async (session) => {
      const appt = (await Appointment.findOne({ _id: appointmentId, salonId }).session(session).lean()) as AppointmentDoc | null;
      if (!appt) throw Errors.notFound('Booking');
      const existing = (await Invoice.findOne({ salonId, appointmentId: appt._id, status: { $ne: 'void' } })
        .session(session)
        .lean()) as InvoiceDoc | null;
      if (existing) return { doc: existing, created: false };
      if (!BILLABLE.includes(appt.status)) {
        throw Errors.conflict('Only confirmed, in-progress or completed bookings can be billed');
      }
      const salon = await Salon.findById(salonId).select('invoicePrefix timezone settings.gstRateBps').session(session).lean();
      if (!salon) throw Errors.notFound('Salon');

      const now = clock.now();
      const year = utcToZoned(now, salon.timezone ?? DEFAULT_TIMEZONE).date.slice(0, 4);
      const seq = await nextSeq(`invoice:${salonId}:${year}`, session);
      const items = (appt.items ?? []).map((i) => ({ name: i.name ?? '', qty: 1, unitPaise: i.pricePaise ?? 0, totalPaise: i.pricePaise ?? 0 }));
      const money = invoiceTotals(
        items.map((i) => i.totalPaise),
        appt.discountPaise ?? 0,
        salon.settings?.gstRateBps ?? 0,
      );
      // Nothing to collect (e.g. a 100% coupon): the invoice is paid as soon as it exists.
      const paidUpFront = money.totalPaise === 0;
      const [doc] = await Invoice.create(
        [
          {
            salonId,
            appointmentId: appt._id,
            number: formatInvoiceNumber(salon.invoicePrefix ?? 'INV', year, seq),
            customer: {
              name: appt.customer?.name ?? 'Customer',
              phone: appt.customer?.phone ?? null,
              salonCustomerId: appt.customer?.salonCustomerId ?? null,
            },
            items,
            ...money,
            paidPaise: 0,
            status: paidUpFront ? 'paid' : 'draft',
            payments: [],
            createdAt: now,
          },
        ],
        { session },
      );
      await Appointment.updateOne(
        { _id: appt._id },
        { $set: { invoiceId: doc!._id, ...(paidUpFront ? { paymentStatus: 'paid' } : {}) } },
        { session },
      );
      return { doc: doc!.toObject() as InvoiceDoc, created: true };
    });
    return { invoice: toInvoiceDTO(r.doc), created: r.created };
  } catch (e) {
    // Two "create" taps at the same moment: the unique index lets one through; the other returns that invoice.
    if (isDuplicateOn(e, INVOICE_APPT_INDEX)) {
      const existing = await findNonVoid(salonId, appointmentId);
      if (existing) return { invoice: toInvoiceDTO(existing), created: false };
    }
    throw e;
  }
}

/** Invoices of a salon, newest first. `date` = the salon-local day the invoice was created. */
export async function listInvoices(
  salonId: string,
  timezone: string,
  query: { date?: string; status?: InvoiceStatus },
): Promise<InvoiceDTO[]> {
  const filter: Record<string, unknown> = { salonId: oid(salonId) };
  if (query.status) filter.status = query.status;
  if (query.date) {
    filter.createdAt = { $gte: zonedToUtc(query.date, '00:00', timezone), $lt: zonedToUtc(addDaysToDate(query.date, 1), '00:00', timezone) };
  }
  const docs = (await Invoice.find(filter).sort({ createdAt: -1, _id: -1 }).limit(LIST_LIMIT).lean()) as InvoiceDoc[];
  return docs.map(toInvoiceDTO);
}

export async function getInvoice(salonId: string, id: string): Promise<InvoiceDTO> {
  const doc = (await Invoice.findOne({ _id: id, salonId }).lean()) as InvoiceDoc | null;
  if (!doc) throw Errors.notFound('Invoice');
  return toInvoiceDTO(doc);
}

function amountDueError(duePaise: number) {
  return duePaise <= 0
    ? Errors.badRequest('This invoice is already fully paid')
    : Errors.badRequest(`This is more than the amount due (${formatINR(duePaise)})`);
}

/**
 * Records a payment. 'online' is charged through the payment provider (dummy by default); cash/upi/card are
 * recorded as 'manual' with a generated reference. The write is ONE conditional update
 * ("paidPaise + amount ≤ totalPaise and not void") inside a transaction, so two payments sent at the same
 * moment can never overpay: only one of them matches.
 */
export async function addPayment(
  salonId: string,
  invoiceId: string,
  input: { method: PaymentMethod; amountPaise: number },
): Promise<InvoiceDTO> {
  const inv = (await Invoice.findOne({ _id: invoiceId, salonId }).lean()) as InvoiceDoc | null;
  if (!inv) throw Errors.notFound('Invoice');
  if (inv.status === 'void') throw Errors.badRequest('This invoice is void');
  const amount = input.amountPaise;
  const due = inv.totalPaise - (inv.paidPaise ?? 0);
  if (amount > due) throw amountDueError(due);

  let provider = 'manual';
  let ref = `${input.method.toUpperCase()}-${randomUUID().slice(0, 8).toUpperCase()}`;
  if (input.method === 'online') {
    const p = getPaymentProvider();
    const charge = await p.charge({ amountPaise: amount, reference: inv.number });
    if (charge.status !== 'succeeded') throw Errors.badRequest('The online payment did not go through. Please try again.');
    provider = p.name;
    ref = charge.providerRef;
  }
  const payment = { method: input.method, amountPaise: amount, provider, ref, at: clock.now() };

  try {
    const doc = await withTxn(async (session) => {
      const updated = (await Invoice.findOneAndUpdate(
        {
          _id: inv._id,
          salonId: inv.salonId,
          status: { $ne: 'void' },
          $expr: { $lte: [{ $add: ['$paidPaise', amount] }, '$totalPaise'] },
        },
        { $inc: { paidPaise: amount }, $push: { payments: payment } },
        { returnDocument: 'after', session },
      ).lean()) as InvoiceDoc | null;
      if (!updated) {
        const now = (await Invoice.findById(inv._id).session(session).lean()) as InvoiceDoc | null;
        if (!now) throw Errors.notFound('Invoice');
        if (now.status === 'void') throw Errors.badRequest('This invoice is void');
        throw amountDueError(now.totalPaise - (now.paidPaise ?? 0));
      }
      const fullyPaid = (updated.paidPaise ?? 0) >= updated.totalPaise;
      if (fullyPaid && updated.status !== 'paid') {
        await Invoice.updateOne({ _id: updated._id }, { $set: { status: 'paid' } }, { session });
        updated.status = 'paid';
      }
      if (updated.appointmentId) {
        await Appointment.updateOne(
          { _id: updated.appointmentId, salonId: updated.salonId },
          { $set: { paymentStatus: fullyPaid ? 'paid' : 'partially_paid' } },
          { session },
        );
      }
      return updated;
    });
    return toInvoiceDTO(doc);
  } catch (e) {
    if (provider !== 'manual') {
      // The provider took the money but we could not record it (e.g. a parallel payment filled the invoice).
      // A real provider would need a refund here; the dummy provider moves no money.
      logger.warn({ invoiceId: String(inv._id), provider, providerRef: ref }, 'Online charge not recorded; refund needed');
    }
    throw e;
  }
}

/** Voids an invoice that has no payments, and frees its booking to be billed again. Voiding twice is harmless. */
export async function voidInvoice(salonId: string, invoiceId: string): Promise<InvoiceDTO> {
  const doc = await withTxn(async (session) => {
    const inv = (await Invoice.findOne({ _id: invoiceId, salonId }).session(session).lean()) as InvoiceDoc | null;
    if (!inv) throw Errors.notFound('Invoice');
    if (inv.status === 'void') return inv;
    if ((inv.paidPaise ?? 0) > 0 || (inv.payments ?? []).length > 0) {
      throw Errors.badRequest('An invoice with payments cannot be voided');
    }
    const updated = (await Invoice.findOneAndUpdate(
      { _id: inv._id, status: { $ne: 'void' }, paidPaise: 0, 'payments.0': { $exists: false } },
      { $set: { status: 'void' } },
      { returnDocument: 'after', session },
    ).lean()) as InvoiceDoc | null;
    if (!updated) throw Errors.conflict('This invoice just changed. Please reload and try again.');
    if (updated.appointmentId) {
      await Appointment.updateOne({ _id: updated.appointmentId, invoiceId: updated._id }, { $set: { invoiceId: null } }, { session });
    }
    return updated;
  });
  return toInvoiceDTO(doc);
}
