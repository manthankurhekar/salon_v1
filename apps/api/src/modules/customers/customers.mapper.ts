import type { SalonCustomerDTO } from '@salonos/shared';
import type { SalonCustomerDoc } from './salonCustomer.model';

export function toSalonCustomerDTO(c: SalonCustomerDoc): SalonCustomerDTO {
  return {
    id: String(c._id),
    name: c.name,
    phone: c.phone ?? null,
    userId: c.userId ? String(c.userId) : null,
    visits: c.visits ?? 0,
    lastVisitAt: c.lastVisitAt ? c.lastVisitAt.toISOString() : null,
    totalSpentPaise: c.totalSpentPaise ?? 0,
    notes: c.notes ?? null,
  };
}
