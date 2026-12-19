import { z } from 'zod';
import { APPOINTMENT_SOURCES, APPOINTMENT_STATUSES } from '../enums';
import { dateStr, idList, indianPhone, isoInstant, objectId, stylistChoice } from './common';

// ---------- public availability ----------
export const availabilityQuery = z.object({
  date: dateStr,
  serviceIds: idList,
  stylistId: stylistChoice.default('any'),
  /** rescheduling: the logged-in customer's own booking, whose time counts as free */
  excludeAppointmentId: objectId.optional(),
});

export const availabilityDatesQuery = z.object({
  from: dateStr.optional(),
  days: z.coerce.number().int().min(1).max(31).default(7),
  serviceIds: idList,
  stylistId: stylistChoice.default('any'),
  excludeAppointmentId: objectId.optional(),
});

// ---------- customer bookings ----------
export const createBookingBody = z.strictObject({
  salonId: objectId,
  serviceIds: z.array(objectId).min(1).max(10),
  stylistId: stylistChoice,
  startAt: isoInstant,
  notes: z.string().trim().max(300).optional(),
  couponCode: z.string().trim().toUpperCase().max(30).optional(),
});

export const myBookingsQuery = z.object({ scope: z.enum(['upcoming', 'past']).default('upcoming') });

export const rescheduleBody = z.strictObject({
  startAt: isoInstant,
  stylistId: stylistChoice.optional(),
});

export const cancelBody = z.strictObject({ reason: z.string().trim().max(200).optional() });

export const reviewBody = z.strictObject({
  rating: z.number().int().min(1).max(5),
  text: z.string().trim().max(1000).optional(),
});

export const couponCheckBody = z.strictObject({
  salonId: objectId,
  code: z.string().trim().toUpperCase().min(1).max(30),
  serviceIds: z.array(objectId).min(1).max(10),
});

// ---------- owner / staff ----------
export const customerInput = z.strictObject({
  name: z.string().trim().min(1).max(80),
  phone: indianPhone.optional(),
});

export const ownerCreateAppointmentBody = z.strictObject({
  customer: customerInput,
  serviceIds: z.array(objectId).min(1).max(10),
  stylistId: objectId,
  startAt: isoInstant,
  notes: z.string().trim().max(300).optional(),
  /** allow outside working hours / over a break (never over another booking) */
  overrideRules: z.boolean().default(false),
});

export const walkinOptionsQuery = z.object({ serviceIds: idList });

export const createWalkinBody = z.strictObject({
  customer: customerInput,
  serviceIds: z.array(objectId).min(1).max(10),
  stylistId: objectId,
  /** omit = the stylist's first time that fits from now */
  startAt: isoInstant.optional(),
  notes: z.string().trim().max(300).optional(),
});

export const appointmentsListQuery = z.object({
  date: dateStr.optional(),
  status: z.enum(APPOINTMENT_STATUSES).optional(),
  stylistId: objectId.optional(),
  source: z.enum(APPOINTMENT_SOURCES).optional(),
});

export const calendarQuery = z.object({ date: dateStr.optional(), stylistId: objectId.optional() });
export const dashboardQuery = z.object({ date: dateStr.optional() });

export const ownerRescheduleBody = z.strictObject({
  startAt: isoInstant,
  stylistId: objectId.optional(),
  overrideRules: z.boolean().default(false),
});

export type CreateBookingBody = z.input<typeof createBookingBody>;
export type RescheduleBody = z.input<typeof rescheduleBody>;
export type CancelBody = z.input<typeof cancelBody>;
export type ReviewBody = z.input<typeof reviewBody>;
export type CouponCheckBody = z.input<typeof couponCheckBody>;
export type OwnerCreateAppointmentBody = z.input<typeof ownerCreateAppointmentBody>;
export type CreateWalkinBody = z.input<typeof createWalkinBody>;
export type OwnerRescheduleBody = z.input<typeof ownerRescheduleBody>;
