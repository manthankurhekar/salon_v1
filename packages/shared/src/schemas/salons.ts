import { z } from 'zod';
import { SERVICE_CATEGORIES } from '../enums';
import { dateStr, slotTimeStr, weekday } from './common';

export const addressInput = z.strictObject({
  line1: z.string().trim().min(1).max(200),
  area: z.string().trim().min(1).max(80),
  city: z.string().trim().min(1).max(80),
  state: z.string().trim().min(1).max(80),
  pincode: z.string().regex(/^[1-9]\d{5}$/, '6-digit pincode'),
});

export const latLngInput = z.strictObject({
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
});

export const openingHoursDay = z
  .strictObject({ day: weekday, open: slotTimeStr, close: slotTimeStr, closed: z.boolean() })
  .refine((d) => d.closed || d.open < d.close, 'Closing time must be after opening time');

export const salonSettingsInput = z.strictObject({
  bufferAfterMin: z.number().int().min(0).max(60),
  minLeadTimeMin: z.number().int().min(0).max(24 * 60),
  maxAdvanceDays: z.number().int().min(1).max(90),
  autoConfirmOnline: z.boolean(),
  approvalTimeoutMin: z.number().int().min(5).max(24 * 60),
  cancellationWindowMin: z.number().int().min(0).max(7 * 24 * 60),
  gstRateBps: z.number().int().min(0).max(2800),
});

export const createSalonBody = z.strictObject({
  name: z.string().trim().min(2).max(80),
  description: z.string().trim().max(1000).optional(),
  phone: z.string().trim().min(10).max(20),
  address: addressInput,
  location: latLngInput.optional(),
  categories: z.array(z.enum(SERVICE_CATEGORIES)).max(10).optional(),
});

export const updateSalonBody = z.strictObject({
  name: z.string().trim().min(2).max(80).optional(),
  description: z.string().trim().max(1000).optional(),
  phone: z.string().trim().min(10).max(20).optional(),
  address: addressInput.optional(),
  location: latLngInput.optional(),
  categories: z.array(z.enum(SERVICE_CATEGORIES)).max(10).optional(),
  settings: salonSettingsInput.partial().optional(),
});

export const salonHoursBody = z.strictObject({
  openingHours: z
    .array(openingHoursDay)
    .length(7)
    .refine((days) => new Set(days.map((d) => d.day)).size === 7, 'Give each weekday exactly once'),
});

export const holidayBody = z.strictObject({ date: dateStr, reason: z.string().trim().max(120).optional() });
export const holidayParams = z.object({ salonId: z.string(), date: dateStr });

export const salonSearchQuery = z.object({
  lat: z.coerce.number().min(-90).max(90).optional(),
  lng: z.coerce.number().min(-180).max(180).optional(),
  radiusKm: z.coerce.number().min(1).max(50).default(10),
  q: z.string().trim().max(80).optional(),
  category: z.enum(SERVICE_CATEGORIES).optional(),
  sort: z.enum(['distance', 'rating']).default('distance'),
  limit: z.coerce.number().int().min(1).max(50).default(20),
  cursor: z.coerce.number().int().min(0).default(0),
});

export const nearQuery = z.object({
  lat: z.coerce.number().min(-90).max(90).optional(),
  lng: z.coerce.number().min(-180).max(180).optional(),
});

export type CreateSalonBody = z.input<typeof createSalonBody>;
export type UpdateSalonBody = z.input<typeof updateSalonBody>;
export type SalonHoursBody = z.input<typeof salonHoursBody>;
export type HolidayBody = z.input<typeof holidayBody>;
export type SalonSearchQuery = z.input<typeof salonSearchQuery>;
