import {
  commissionRuleBody,
  couponBody,
  idParams,
  listingProductBody,
  planBody,
  promotionBody,
  salonListingBody,
  salonSubscriptionBody,
} from '@salonos/shared';
import { ApiRouter } from '../../lib/http';
import { adminOnly } from '../../middleware/auth';
import * as c from './admin.controller';
import {
  commissionRulePatchBody,
  couponPatchBody,
  listingProductPatchBody,
  planPatchBody,
  promotionPatchBody,
} from './admin.schemas';

/** Platform admin: plans, listings, commissions, coupons, promotions. Every route is admin-only. */
const tag = 'Admin';
const mw = adminOnly;
const secure = true;

export const adminRouter = new ApiRouter()
  // plans
  .route({ method: 'get', path: '/admin/plans', tag, summary: 'List subscription plans', secure, middleware: mw, handler: c.listPlans })
  .route({ method: 'post', path: '/admin/plans', tag, summary: 'Create a plan', secure, middleware: mw, schemas: { body: planBody }, status: 201, handler: c.createPlan })
  .route({ method: 'patch', path: '/admin/plans/:id', tag, summary: 'Change a plan', secure, middleware: mw, schemas: { params: idParams, body: planPatchBody }, handler: c.updatePlan })
  // listing products
  .route({ method: 'get', path: '/admin/listing-products', tag, summary: 'List featured/premium listing products', secure, middleware: mw, handler: c.listListingProducts })
  .route({ method: 'post', path: '/admin/listing-products', tag, summary: 'Create a listing product', secure, middleware: mw, schemas: { body: listingProductBody }, status: 201, handler: c.createListingProduct })
  .route({ method: 'patch', path: '/admin/listing-products/:id', tag, summary: 'Change a listing product', secure, middleware: mw, schemas: { params: idParams, body: listingProductPatchBody }, handler: c.updateListingProduct })
  // commission rules
  .route({ method: 'get', path: '/admin/commission-rules', tag, summary: 'List commission rules', secure, middleware: mw, handler: c.listCommissionRules })
  .route({ method: 'post', path: '/admin/commission-rules', tag, summary: 'Create a commission rule', secure, middleware: mw, schemas: { body: commissionRuleBody }, status: 201, handler: c.createCommissionRule })
  .route({ method: 'patch', path: '/admin/commission-rules/:id', tag, summary: 'Change a commission rule', secure, middleware: mw, schemas: { params: idParams, body: commissionRulePatchBody }, handler: c.updateCommissionRule })
  // coupons
  .route({ method: 'get', path: '/admin/coupons', tag, summary: 'List coupons', secure, middleware: mw, handler: c.listCoupons })
  .route({ method: 'post', path: '/admin/coupons', tag, summary: 'Create a coupon', secure, middleware: mw, schemas: { body: couponBody }, status: 201, handler: c.createCoupon })
  .route({ method: 'patch', path: '/admin/coupons/:id', tag, summary: 'Change a coupon', secure, middleware: mw, schemas: { params: idParams, body: couponPatchBody }, handler: c.updateCoupon })
  // promotions
  .route({ method: 'get', path: '/admin/promotions', tag, summary: 'List promotions (home banners)', secure, middleware: mw, handler: c.listPromotions })
  .route({ method: 'post', path: '/admin/promotions', tag, summary: 'Create a promotion', secure, middleware: mw, schemas: { body: promotionBody }, status: 201, handler: c.createPromotion })
  .route({ method: 'patch', path: '/admin/promotions/:id', tag, summary: 'Change a promotion', secure, middleware: mw, schemas: { params: idParams, body: promotionPatchBody }, handler: c.updatePromotion })
  // salons
  .route({ method: 'patch', path: '/admin/salons/:id/listing', tag, summary: 'Give a salon a featured/premium listing', secure, middleware: mw, schemas: { params: idParams, body: salonListingBody }, handler: c.setSalonListing })
  .route({ method: 'patch', path: '/admin/salons/:id/subscription', tag, summary: "Change a salon's plan", secure, middleware: mw, schemas: { params: idParams, body: salonSubscriptionBody }, handler: c.setSalonSubscription });
