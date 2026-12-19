import { commissionRuleBody, couponBody, listingProductBody, planBody, promotionBody } from '@salonos/shared';
import { z } from 'zod';

/**
 * PATCH bodies for the admin config routes, built from the shared create schemas.
 * Two things the shared schemas can't do for a PATCH:
 * - `.partial()` keeps defaults in Zod 4, so `PATCH {name}` would also reset `active: true`. Here every field is
 *   made optional WITHOUT its default.
 * - `.partial()` throws on schemas with refinements (commissionRuleBody). The cross-field rules are checked
 *   again in the service, on the merged result.
 */
function withoutDefault(s: z.ZodType): z.ZodType {
  let t = s;
  while (t instanceof z.ZodDefault) t = t.unwrap() as z.ZodType;
  return t.optional();
}

function patchOf(shape: Record<string, z.ZodType>, replace: Record<string, z.ZodType> = {}) {
  const out: Record<string, z.ZodType> = {};
  for (const [k, v] of Object.entries(shape)) out[k] = replace[k] ?? withoutDefault(v);
  return z.strictObject(out).refine((o) => Object.keys(o).length > 0, 'Send at least one field to change');
}

type PlanOut = z.output<typeof planBody>;
export type PlanPatch = Partial<Omit<PlanOut, 'features'>> & { features?: Partial<PlanOut['features']> };
export type ListingProductPatch = Partial<z.output<typeof listingProductBody>>;
export type CommissionRulePatch = Partial<z.output<typeof commissionRuleBody>>;
export type CouponPatch = Partial<z.output<typeof couponBody>>;
export type PromotionPatch = Partial<z.output<typeof promotionBody>>;

export const planPatchBody = patchOf(planBody.shape, {
  features: planBody.shape.features.partial().optional(),
}) as unknown as z.ZodType<PlanPatch>;
export const listingProductPatchBody = patchOf(listingProductBody.shape) as unknown as z.ZodType<ListingProductPatch>;
export const commissionRulePatchBody = patchOf(commissionRuleBody.shape) as unknown as z.ZodType<CommissionRulePatch>;
export const couponPatchBody = patchOf(couponBody.shape) as unknown as z.ZodType<CouponPatch>;
export const promotionPatchBody = patchOf(promotionBody.shape) as unknown as z.ZodType<PromotionPatch>;
