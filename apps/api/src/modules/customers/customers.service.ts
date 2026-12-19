import type { Page, SalonCustomerDTO, SalonCustomerDetailDTO } from '@salonos/shared';
import { Errors } from '../../lib/errors';
import { oid } from '../../lib/ids';
import type { AppointmentDoc } from '../appointments/appointment.model';
import { Appointment } from '../appointments/appointment.model';
import { toAppointmentDTOs } from '../appointments/appointment.mapper';
import { toSalonCustomerDTO } from './customers.mapper';
import { SalonCustomer, type SalonCustomerDoc } from './salonCustomer.model';

/** How many past appointments the customer detail screen shows. */
export const DETAIL_APPOINTMENTS_LIMIT = 50;
/** A search needs at least this many digits before it also matches phone numbers. */
const MIN_PHONE_DIGITS = 3;

/** Makes user text safe to use inside a RegExp: "a.*" matches the literal text "a.*", not everything. */
export function escapeRegex(text: string): string {
  return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * The salon's client list, newest visit first (clients who never visited come last).
 * `q` matches the name (any case, as plain text) or, when it has 3+ digits, the phone number.
 */
export async function listCustomers(
  salonId: string,
  query: { q?: string; limit: number; cursor: number },
): Promise<Page<SalonCustomerDTO>> {
  const term = query.q?.trim();
  const or: Array<Record<string, unknown>> = [];
  if (term) {
    or.push({ name: { $regex: escapeRegex(term), $options: 'i' } });
    const digits = term.replace(/\D/g, '');
    if (digits.length >= MIN_PHONE_DIGITS) or.push({ phone: { $regex: digits } });
  }
  const docs = (await SalonCustomer.find({ salonId: oid(salonId), ...(or.length ? { $or: or } : {}) })
    // In a descending sort MongoDB puts null/missing lastVisitAt after every real date.
    .sort({ lastVisitAt: -1, _id: -1 })
    .skip(query.cursor)
    .limit(query.limit + 1)
    .lean()) as SalonCustomerDoc[];
  const hasMore = docs.length > query.limit;
  return {
    items: docs.slice(0, query.limit).map(toSalonCustomerDTO),
    nextCursor: hasMore ? query.cursor + query.limit : null,
  };
}

/** One client with their latest 50 appointments at this salon. Another salon's client → 404. */
export async function getCustomer(salonId: string, id: string): Promise<SalonCustomerDetailDTO> {
  const c = (await SalonCustomer.findOne({ _id: id, salonId }).lean()) as SalonCustomerDoc | null;
  if (!c) throw Errors.notFound('Customer');
  const appts = (await Appointment.find({ salonId, 'customer.salonCustomerId': c._id })
    .sort({ startAt: -1, _id: -1 })
    .limit(DETAIL_APPOINTMENTS_LIMIT)
    .lean()) as AppointmentDoc[];
  return { ...toSalonCustomerDTO(c), appointments: await toAppointmentDTOs(appts) };
}

/** Owner edits a client's name or notes. An empty notes text clears the notes. */
export async function updateCustomer(salonId: string, id: string, input: { name?: string; notes?: string }): Promise<SalonCustomerDTO> {
  const set: Record<string, unknown> = {};
  if (input.name !== undefined) set.name = input.name;
  if (input.notes !== undefined) set.notes = input.notes === '' ? null : input.notes;
  const doc = (
    Object.keys(set).length
      ? await SalonCustomer.findOneAndUpdate({ _id: id, salonId }, { $set: set }, { returnDocument: 'after' }).lean()
      : await SalonCustomer.findOne({ _id: id, salonId }).lean()
  ) as SalonCustomerDoc | null;
  if (!doc) throw Errors.notFound('Customer');
  return toSalonCustomerDTO(doc);
}
