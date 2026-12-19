import { z } from 'zod';
import { dateStr, isoInstant, objectId, paise } from './common';

export const planBody = z.strictObject({
  code: z.string().trim().min(2).max(40),
  name: z.string().trim().min(2).max(60),
  pricePaise: paise,
  period: z.enum(['monthly', 'yearly']),
  trialDays: z.number().int().min(0).max(90).default(0),
  features: z.strictObject({
    maxStaff: z.number().int().min(1).max(500),
    maxServices: z.number().int().min(1).max(1000),
    onlineBooking: z.boolean(),
    whatsappReminders: z.boolean(),
    premiumAnalytics: z.boolean(),
    featuredSlots: z.number().int().min(0).max(100),
  }),
  active: z.boolean().default(true),
  sortOrder: z.number().int().min(0).default(0),
});

export const listingProductBody = z.strictObject({
  code: z.string().trim().min(2).max(40),
  name: z.string().trim().min(2).max(60),
  kind: z.enum(['featured', 'premium']),
  placement: z.enum(['home_popular', 'search_top']),
  pricePaise: paise,
  durationDays: z.number().int().min(1).max(365),
  active: z.boolean().default(true),
});

export const commissionRuleBody = z
  .strictObject({
    scope: z.enum(['global', 'plan', 'salon']),
    planId: objectId.optional(),
    salonId: objectId.optional(),
    source: z.enum(['online']).default('online'),
    type: z.enum(['percent', 'flat']),
    valueBps: z.number().int().min(0).max(10000).optional(),
    valuePaise: paise.optional(),
    capPaise: paise.optional(),
    effectiveFrom: isoInstant,
    effectiveTo: isoInstant.optional(),
    active: z.boolean().default(true),
  })
  .refine((r) => (r.type === 'percent' ? r.valueBps !== undefined : r.valuePaise !== undefined), 'Give valueBps for percent or valuePaise for flat')
  .refine((r) => (r.scope === 'plan' ? !!r.planId : r.scope === 'salon' ? !!r.salonId : true), 'planId/salonId required for that scope');

export const couponBody = z.strictObject({
  code: z.string().trim().toUpperCase().min(2).max(30),
  type: z.enum(['percent', 'flat']),
  valueBps: z.number().int().min(0).max(10000).optional(),
  valuePaise: paise.optional(),
  maxDiscountPaise: paise.optional(),
  minOrderPaise: paise.optional(),
  firstBookingOnly: z.boolean().default(false),
  validFrom: dateStr,
  validTo: dateStr,
  usageLimit: z.number().int().min(1).optional(),
  active: z.boolean().default(true),
});

export const promotionBody = z.strictObject({
  label: z.string().trim().max(40).default('Special offer'),
  title: z.string().trim().min(2).max(80),
  subtitle: z.string().trim().max(120).optional(),
  couponCode: z.string().trim().toUpperCase().max(30).optional(),
  placement: z.enum(['home_banner']).default('home_banner'),
  validFrom: dateStr,
  validTo: dateStr,
  active: z.boolean().default(true),
});

export const salonListingBody = z.strictObject({
  productCode: z.string().trim().min(2).max(40),
  startsAt: isoInstant.optional(),
});

export const salonSubscriptionBody = z.strictObject({ planCode: z.string().trim().min(2).max(40) });
