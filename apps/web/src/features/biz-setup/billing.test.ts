import { describe, expect, it } from 'vitest';
import {
  amountDuePaise,
  barWidthPct,
  billableAppointments,
  canTakePayment,
  canVoid,
  checkPaymentAmount,
  formatPct,
  gstLabel,
  hourLabel,
  invoiceStatusMeta,
  isBillable,
  isInvoiceFilter,
  PAYMENT_METHOD_LABEL,
} from './billing';

describe('amountDuePaise', () => {
  it('is total minus paid', () => {
    expect(amountDuePaise({ status: 'draft', totalPaise: 59800, paidPaise: 20000 })).toBe(39800);
  });
  it('is 0 when fully paid or void', () => {
    expect(amountDuePaise({ status: 'paid', totalPaise: 59800, paidPaise: 59800 })).toBe(0);
    expect(amountDuePaise({ status: 'void', totalPaise: 59800, paidPaise: 0 })).toBe(0);
  });
  it('never goes below 0', () => {
    expect(amountDuePaise({ status: 'draft', totalPaise: 100, paidPaise: 200 })).toBe(0);
  });
});

describe('invoiceStatusMeta', () => {
  it('never shows the word "draft"', () => {
    expect(invoiceStatusMeta({ status: 'draft', paidPaise: 0 })).toEqual({ label: 'Unpaid', tone: 'pending' });
    expect(invoiceStatusMeta({ status: 'draft', paidPaise: 100 })).toEqual({ label: 'Part paid', tone: 'pending' });
  });
  it('maps paid and void to their tones', () => {
    expect(invoiceStatusMeta({ status: 'paid', paidPaise: 59800 })).toEqual({ label: 'Paid', tone: 'confirmed' });
    expect(invoiceStatusMeta({ status: 'void', paidPaise: 0 })).toEqual({ label: 'Void', tone: 'ended' });
  });
});

describe('payment method labels', () => {
  it('has a plain label for every method', () => {
    expect(PAYMENT_METHOD_LABEL).toEqual({ cash: 'Cash', upi: 'UPI', card: 'Card', online: 'Online (test)' });
  });
});

describe('isBillable / billableAppointments', () => {
  const a = (status: string, invoiceId: string | null, startAt: string) =>
    ({ status, invoiceId, startAt }) as { status: 'completed'; invoiceId: string | null; startAt: string };

  it('allows confirmed, in progress and completed bookings without an invoice', () => {
    expect(isBillable({ status: 'confirmed', invoiceId: null })).toBe(true);
    expect(isBillable({ status: 'in_progress', invoiceId: null })).toBe(true);
    expect(isBillable({ status: 'completed', invoiceId: null })).toBe(true);
  });
  it('refuses bookings that already have an invoice or are not billable', () => {
    expect(isBillable({ status: 'completed', invoiceId: 'abc' })).toBe(false);
    expect(isBillable({ status: 'pending', invoiceId: null })).toBe(false);
    expect(isBillable({ status: 'cancelled', invoiceId: null })).toBe(false);
    expect(isBillable({ status: 'no_show', invoiceId: null })).toBe(false);
  });
  it('filters and sorts earliest first', () => {
    const list = [
      a('completed', null, '2026-12-19T09:00:00.000Z'),
      a('cancelled', null, '2026-12-19T05:00:00.000Z'),
      a('confirmed', null, '2026-12-19T06:00:00.000Z'),
      a('completed', 'inv1', '2026-12-19T04:00:00.000Z'),
    ];
    expect(billableAppointments(list).map((x) => x.startAt)).toEqual(['2026-12-19T06:00:00.000Z', '2026-12-19T09:00:00.000Z']);
  });
});

describe('canVoid / canTakePayment', () => {
  const inv = { status: 'draft' as const, totalPaise: 1000, paidPaise: 0, payments: [] };
  it('voids only an unpaid, not-void invoice', () => {
    expect(canVoid(inv)).toBe(true);
    expect(canVoid({ ...inv, status: 'void' })).toBe(false);
    expect(canVoid({ ...inv, paidPaise: 500, payments: [{ method: 'cash', amountPaise: 500, provider: 'manual', ref: 'x', at: '' }] })).toBe(false);
  });
  it('takes payment only while money is due', () => {
    expect(canTakePayment(inv)).toBe(true);
    expect(canTakePayment({ ...inv, paidPaise: 1000 })).toBe(false);
    expect(canTakePayment({ ...inv, status: 'void' })).toBe(false);
  });
});

describe('checkPaymentAmount', () => {
  it('turns rupees into paise', () => {
    expect(checkPaymentAmount('598', 59800)).toEqual({ paise: 59800, error: null });
    expect(checkPaymentAmount('199.50', 59800)).toEqual({ paise: 19950, error: null });
  });
  it('refuses empty, zero, junk and more than due', () => {
    expect(checkPaymentAmount('', 59800).error).toMatch(/amount/i);
    expect(checkPaymentAmount('abc', 59800).error).toMatch(/amount/i);
    expect(checkPaymentAmount('0', 59800).error).toMatch(/more than ₹0/);
    expect(checkPaymentAmount('599', 59800).error).toMatch(/more than the amount due/);
  });
});

describe('barWidthPct', () => {
  it('scales to the biggest value', () => {
    expect(barWidthPct(50, 100)).toBe(50);
    expect(barWidthPct(100, 100)).toBe(100);
  });
  it('keeps zero at zero and shows a sliver for tiny values', () => {
    expect(barWidthPct(0, 100)).toBe(0);
    expect(barWidthPct(1, 1000)).toBe(2);
  });
  it('is 0 when there is no data', () => {
    expect(barWidthPct(10, 0)).toBe(0);
  });
});

describe('small labels', () => {
  it('formats percents and hours', () => {
    expect(formatPct(40)).toBe('40%');
    expect(formatPct(12.5)).toBe('12.5%');
    expect(hourLabel(0)).toBe('12 AM');
    expect(hourLabel(12)).toBe('12 PM');
    expect(hourLabel(14)).toBe('2 PM');
  });
  it('accepts only known filters', () => {
    expect(isInvoiceFilter('draft')).toBe(true);
    expect(isInvoiceFilter('all')).toBe(true);
    expect(isInvoiceFilter('paid ')).toBe(false);
    expect(isInvoiceFilter(null)).toBe(false);
  });
});

describe('gstLabel', () => {
  it('works the rate out from the invoice', () => {
    expect(gstLabel({ subtotalPaise: 59800, discountPaise: 0, taxPaise: 10764 })).toBe('GST (18%)');
    expect(gstLabel({ subtotalPaise: 19950, discountPaise: 0, taxPaise: 998 })).toBe('GST (5%)');
    expect(gstLabel({ subtotalPaise: 59800, discountPaise: 11960, taxPaise: 8611 })).toBe('GST (18%)');
  });
  it('says just "GST" when there is no tax', () => {
    expect(gstLabel({ subtotalPaise: 59800, discountPaise: 0, taxPaise: 0 })).toBe('GST');
    expect(gstLabel({ subtotalPaise: 0, discountPaise: 0, taxPaise: 0 })).toBe('GST');
  });
});
