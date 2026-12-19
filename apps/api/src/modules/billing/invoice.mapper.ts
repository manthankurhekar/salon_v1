import type { InvoiceDTO } from '@salonos/shared';
import type { InvoiceDoc } from './invoice.model';

export function toInvoiceDTO(i: InvoiceDoc): InvoiceDTO {
  return {
    id: String(i._id),
    number: i.number,
    salonId: String(i.salonId),
    appointmentId: i.appointmentId ? String(i.appointmentId) : null,
    customer: { name: i.customer?.name ?? '', phone: i.customer?.phone ?? null },
    items: (i.items ?? []).map((it) => ({
      name: it.name ?? '',
      qty: it.qty ?? 1,
      unitPaise: it.unitPaise ?? 0,
      totalPaise: it.totalPaise ?? 0,
    })),
    subtotalPaise: i.subtotalPaise,
    discountPaise: i.discountPaise ?? 0,
    taxPaise: i.taxPaise ?? 0,
    totalPaise: i.totalPaise,
    paidPaise: i.paidPaise ?? 0,
    status: i.status ?? 'draft',
    payments: (i.payments ?? []).map((p) => ({
      method: p.method!,
      amountPaise: p.amountPaise ?? 0,
      provider: p.provider ?? '',
      ref: p.ref ?? '',
      at: p.at ? p.at.toISOString() : '',
    })),
    createdAt: i.createdAt.toISOString(),
  };
}
