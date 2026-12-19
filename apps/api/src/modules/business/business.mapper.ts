import type { CommissionRuleDTO, CouponDTO, ListingProductDTO, PlanDTO, PromotionDTO } from '@salonos/shared';
import type { Types } from 'mongoose';
import type { CommissionRuleDoc, CouponDoc, ListingProductDoc, PlanDoc, PromotionDoc } from './business.models';

const idOf = (id: Types.ObjectId | string | null | undefined): string | null => (id == null ? null : String(id));

export function toPlanDTO(p: PlanDoc): PlanDTO {
  const f = p.features;
  return {
    id: String(p._id),
    code: p.code,
    name: p.name,
    pricePaise: p.pricePaise,
    period: p.period,
    trialDays: p.trialDays ?? 0,
    features: {
      maxStaff: f?.maxStaff ?? 0,
      maxServices: f?.maxServices ?? 0,
      onlineBooking: f?.onlineBooking ?? true,
      whatsappReminders: f?.whatsappReminders ?? false,
      premiumAnalytics: f?.premiumAnalytics ?? false,
      featuredSlots: f?.featuredSlots ?? 0,
    },
    active: p.active ?? true,
    sortOrder: p.sortOrder ?? 0,
  };
}

export function toListingProductDTO(l: ListingProductDoc): ListingProductDTO {
  return {
    id: String(l._id),
    code: l.code,
    name: l.name,
    kind: l.kind,
    placement: l.placement,
    pricePaise: l.pricePaise,
    durationDays: l.durationDays,
    active: l.active ?? true,
  };
}

export function toCommissionRuleDTO(r: CommissionRuleDoc): CommissionRuleDTO {
  return {
    id: String(r._id),
    scope: r.scope,
    planId: idOf(r.planId),
    salonId: idOf(r.salonId),
    source: 'online',
    type: r.type,
    valueBps: r.valueBps ?? null,
    valuePaise: r.valuePaise ?? null,
    capPaise: r.capPaise ?? null,
    effectiveFrom: r.effectiveFrom.toISOString(),
    effectiveTo: r.effectiveTo ? r.effectiveTo.toISOString() : null,
    active: r.active ?? true,
  };
}

export function toCouponDTO(c: CouponDoc): CouponDTO {
  return {
    id: String(c._id),
    code: c.code,
    type: c.type,
    valueBps: c.valueBps ?? null,
    valuePaise: c.valuePaise ?? null,
    maxDiscountPaise: c.maxDiscountPaise ?? null,
    minOrderPaise: c.minOrderPaise ?? null,
    firstBookingOnly: !!c.firstBookingOnly,
    validFrom: c.validFrom,
    validTo: c.validTo,
    usageLimit: c.usageLimit ?? null,
    usedCount: c.usedCount ?? 0,
    active: c.active ?? true,
  };
}

export function toPromotionDTO(p: PromotionDoc): PromotionDTO {
  return {
    id: String(p._id),
    label: p.label ?? 'Special offer',
    title: p.title,
    subtitle: p.subtitle ?? null,
    couponCode: p.couponCode ?? null,
  };
}
