import { z } from 'zod';
import { SERVICE_CATEGORIES, SERVICE_GENDERS } from '../enums';
import { dateStr, indianPhone, objectId, paise, slotTimeStr, weekday } from './common';
import { password } from './auth';

// ---------- services ----------
const serviceFields = {
  name: z.string().trim().min(2).max(80),
  category: z.enum(SERVICE_CATEGORIES),
  durationMin: z.number().int().min(5).max(480).refine((n) => n % 5 === 0, 'Use 5-minute steps'),
  pricePaise: paise,
  gender: z.enum(SERVICE_GENDERS),
  description: z.string().trim().max(500).optional(),
  sortOrder: z.number().int().min(0).max(1000).optional(),
};
export const createServiceBody = z.strictObject({ ...serviceFields, gender: serviceFields.gender.default('unisex') });
/** No defaults here: a PATCH that leaves a field out must not reset it (Zod's .partial() keeps .default()). */
export const updateServiceBody = z.strictObject(serviceFields).partial().extend({ active: z.boolean().optional() });

// ---------- staff ----------
export const workingDayInput = z
  .strictObject({ day: weekday, start: slotTimeStr, end: slotTimeStr, off: z.boolean() })
  .refine((d) => d.off || d.start < d.end, 'End must be after start');

export const breakInput = z
  .strictObject({
    days: z.array(weekday).min(1).max(7),
    start: slotTimeStr,
    end: slotTimeStr,
    label: z.string().trim().max(40).default('Break'),
  })
  .refine((b) => b.start < b.end, 'Break end must be after start');

export const staffScheduleBody = z.strictObject({
  workingHours: z
    .array(workingDayInput)
    .length(7)
    .refine((days) => new Set(days.map((d) => d.day)).size === 7, 'Give each weekday exactly once'),
  breaks: z.array(breakInput).max(20),
});

export const createStaffBody = z.strictObject({
  name: z.string().trim().min(1).max(60),
  title: z.string().trim().max(60).optional(),
  phone: indianPhone.optional(),
  serviceIds: z.array(objectId).max(100).default([]),
  workingHours: staffScheduleBody.shape.workingHours.optional(),
  breaks: staffScheduleBody.shape.breaks.optional(),
  displayOrder: z.number().int().min(0).max(1000).optional(),
  /** the owner adding themselves as a stylist */
  linkToMe: z.boolean().optional(),
});

export const updateStaffBody = z.strictObject({
  name: z.string().trim().min(1).max(60).optional(),
  title: z.string().trim().max(60).optional(),
  phone: indianPhone.optional(),
  serviceIds: z.array(objectId).max(100).optional(),
  displayOrder: z.number().int().min(0).max(1000).optional(),
  active: z.boolean().optional(),
});

export const timeOffBody = z
  .strictObject({ from: dateStr, to: dateStr, reason: z.string().trim().max(120).optional() })
  .refine((t) => t.from <= t.to, '"to" must be on or after "from"');
export const timeOffParams = z.object({ salonId: objectId, id: objectId, timeOffId: objectId });

export const staffLoginBody = z
  .strictObject({ phone: indianPhone.optional(), email: z.email().toLowerCase().optional(), tempPassword: password })
  .refine((b) => b.phone || b.email, 'Give a phone or an email');

export type CreateServiceBody = z.input<typeof createServiceBody>;
export type UpdateServiceBody = z.input<typeof updateServiceBody>;
export type StaffScheduleBody = z.input<typeof staffScheduleBody>;
export type CreateStaffBody = z.input<typeof createStaffBody>;
export type UpdateStaffBody = z.input<typeof updateStaffBody>;
export type TimeOffBody = z.input<typeof timeOffBody>;
export type StaffLoginBody = z.input<typeof staffLoginBody>;
