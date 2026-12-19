import { couponCheckBody } from '@salonos/shared';
import { ApiRouter, type Ctx } from '../../lib/http';
import { optionalAuth } from '../../middleware/auth';
import { getSalonById, loadServices } from '../scheduling/loaders';
import { checkCoupon } from './coupons.service';

export const couponsRouter = new ApiRouter().route({
  method: 'post',
  path: '/coupons/check',
  tag: 'Coupons',
  summary: 'Preview a coupon for the chosen services (valid:false with a reason instead of an error)',
  middleware: [optionalAuth],
  schemas: { body: couponCheckBody },
  handler: async ({ body, auth }: Ctx<{ body: typeof couponCheckBody }>) => {
    const salon = await getSalonById(body.salonId);
    const services = await loadServices(body.salonId, body.serviceIds);
    return checkCoupon(body.code, services.subtotalPaise, auth?.role === 'customer' ? auth.userId : null, salon.timezone);
  },
});
