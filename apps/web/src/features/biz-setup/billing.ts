import type { AppointmentDTO, AppointmentStatus, InvoiceDTO, InvoiceStatus, PaymentMethod } from '@salonos/shared';
import type { StatusTone } from '@/components/ui';
import { bpsToPercentInput, parseRupees } from './forms';

/* Pure helpers for the Billing and Invoice screens. */

/** Bookings the API can bill (same list as the server's BILLABLE). */
export const BILLABLE_STATUSES: readonly AppointmentStatus[] = ['confirmed', 'in_progress', 'completed'];

/** A booking that can get a new invoice: billable status and no invoice yet. */
export function isBillable(appt: Pick<AppointmentDTO, 'status' | 'invoiceId'>): boolean {
  return BILLABLE_STATUSES.includes(appt.status) && !appt.invoiceId;
}

/** Billable bookings, earliest first. */
export function billableAppointments<T extends Pick<AppointmentDTO, 'status' | 'invoiceId' | 'startAt'>>(list: readonly T[]): T[] {
  return list.filter(isBillable).sort((a, b) => a.startAt.localeCompare(b.startAt));
}

/** Money still to collect. 0 for a void invoice or when fully paid. */
export function amountDuePaise(inv: Pick<InvoiceDTO, 'status' | 'totalPaise' | 'paidPaise'>): number {
  if (inv.status === 'void') return 0;
  return Math.max(0, inv.totalPaise - inv.paidPaise);
}

export interface InvoiceStatusMeta {
  label: string;
  tone: StatusTone;
}

/**
 * Label + colour for an invoice. "draft" is shown as "Unpaid" (or "Part paid" once some money came in),
 * so owners never see the word "draft".
 */
export function invoiceStatusMeta(inv: Pick<InvoiceDTO, 'status' | 'paidPaise'>): InvoiceStatusMeta {
  switch (inv.status) {
    case 'paid':
      return { label: 'Paid', tone: 'confirmed' };
    case 'void':
      return { label: 'Void', tone: 'ended' };
    default:
      return inv.paidPaise > 0 ? { label: 'Part paid', tone: 'pending' } : { label: 'Unpaid', tone: 'pending' };
  }
}

export const PAYMENT_METHOD_LABEL: Record<PaymentMethod, string> = {
  cash: 'Cash',
  upi: 'UPI',
  card: 'Card',
  online: 'Online (test)',
};

/** Order of the method chips in "Mark paid". */
export const PAYMENT_METHOD_ORDER: readonly PaymentMethod[] = ['cash', 'upi', 'card', 'online'];

export function canVoid(inv: Pick<InvoiceDTO, 'status' | 'paidPaise' | 'payments'>): boolean {
  return inv.status !== 'void' && inv.paidPaise === 0 && inv.payments.length === 0;
}

export function canTakePayment(inv: Pick<InvoiceDTO, 'status' | 'totalPaise' | 'paidPaise'>): boolean {
  return inv.status !== 'void' && amountDuePaise(inv) > 0;
}

/** The status filter tabs on the Billing screen ('all' = no filter). */
export type InvoiceFilter = 'all' | InvoiceStatus;
export const INVOICE_FILTERS: ReadonlyArray<{ value: InvoiceFilter; label: string }> = [
  { value: 'all', label: 'All' },
  { value: 'draft', label: 'Unpaid' },
  { value: 'paid', label: 'Paid' },
  { value: 'void', label: 'Void' },
];

export function isInvoiceFilter(v: string | null): v is InvoiceFilter {
  return v === 'all' || v === 'draft' || v === 'paid' || v === 'void';
}

/**
 * Check the amount typed in "Mark paid" (rupees) against what is due (paise).
 * Returns the amount in paise, or a plain-English problem.
 */
export function checkPaymentAmount(input: string, duePaise: number): { paise: number; error: null } | { paise: null; error: string } {
  const paise = parseRupees(input);
  if (paise === null) return { paise: null, error: 'Enter the amount in rupees, e.g. 598' };
  if (paise <= 0) return { paise: null, error: 'Amount must be more than ₹0' };
  if (paise > duePaise) return { paise: null, error: 'This is more than the amount due' };
  return { paise, error: null };
}

/** Bar length in % of the biggest value. 0 stays 0; a small non-zero value still shows a sliver (2%). */
export function barWidthPct(value: number, max: number): number {
  if (!(max > 0) || !(value > 0)) return 0;
  return Math.min(100, Math.max(2, Math.round((value / max) * 100)));
}

/** "12.5" → "12.5%", 40 → "40%". */
export function formatPct(pct: number): string {
  return `${Number.isInteger(pct) ? pct : pct.toFixed(1)}%`;
}

/** 14 → "2 PM", 0 → "12 AM" */
export function hourLabel(hour: number): string {
  const h12 = hour % 12 === 0 ? 12 : hour % 12;
  return `${h12} ${hour >= 12 ? 'PM' : 'AM'}`;
}

/**
 * "GST (18%)": the rate is worked out from the invoice itself (tax ÷ (subtotal − discount)), because the salon's
 * GST setting may have changed after the invoice was made. Just "GST" when there is no tax.
 */
export function gstLabel(inv: Pick<InvoiceDTO, 'subtotalPaise' | 'discountPaise' | 'taxPaise'>): string {
  const base = inv.subtotalPaise - inv.discountPaise;
  if (inv.taxPaise <= 0 || base <= 0) return 'GST';
  const bps = Math.round((inv.taxPaise * 10000) / base);
  return `GST (${bpsToPercentInput(bps)}%)`;
}
