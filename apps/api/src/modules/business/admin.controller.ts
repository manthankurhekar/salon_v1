import type {
  commissionRuleBody,
  couponBody,
  idParams,
  listingProductBody,
  planBody,
  promotionBody,
  salonListingBody,
  salonSubscriptionBody,
} from '@salonos/shared';
import type { z } from 'zod';
import type { Ctx } from '../../lib/http';
import type {
  commissionRulePatchBody,
  couponPatchBody,
  listingProductPatchBody,
  planPatchBody,
  promotionPatchBody,
} from './admin.schemas';
import * as rules from './commissionRules.service';
import * as coupons from './couponAdmin.service';
import * as listings from './listings.service';
import * as plans from './plans.service';
import * as promos from './promotions.service';

type Create<B extends z.ZodType> = Ctx<{ body: B }>;
type Patch<B extends z.ZodType> = Ctx<{ params: typeof idParams; body: B }>;

export const listPlans = () => plans.listPlans();
export const createPlan = ({ body }: Create<typeof planBody>) => plans.createPlan(body);
export const updatePlan = ({ params, body }: Patch<typeof planPatchBody>) => plans.updatePlan(params.id, body);

export const listListingProducts = () => listings.listListingProducts();
export const createListingProduct = ({ body }: Create<typeof listingProductBody>) => listings.createListingProduct(body);
export const updateListingProduct = ({ params, body }: Patch<typeof listingProductPatchBody>) =>
  listings.updateListingProduct(params.id, body);

export const listCommissionRules = () => rules.listCommissionRules();
export const createCommissionRule = ({ body }: Create<typeof commissionRuleBody>) => rules.createCommissionRule(body);
export const updateCommissionRule = ({ params, body }: Patch<typeof commissionRulePatchBody>) =>
  rules.updateCommissionRule(params.id, body);

export const listCoupons = () => coupons.listCoupons();
export const createCoupon = ({ body }: Create<typeof couponBody>) => coupons.createCoupon(body);
export const updateCoupon = ({ params, body }: Patch<typeof couponPatchBody>) => coupons.updateCoupon(params.id, body);

export const listPromotions = () => promos.listPromotions();
export const createPromotion = ({ body }: Create<typeof promotionBody>) => promos.createPromotion(body);
export const updatePromotion = ({ params, body }: Patch<typeof promotionPatchBody>) => promos.updatePromotion(params.id, body);

export const setSalonListing = ({ params, body }: Patch<typeof salonListingBody>) => listings.setSalonListing(params.id, body);
export const setSalonSubscription = ({ params, body }: Patch<typeof salonSubscriptionBody>) =>
  plans.setSalonSubscription(params.id, body.planCode);
