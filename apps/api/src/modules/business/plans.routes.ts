import { salonParams, type SalonPlanDTO } from '@salonos/shared';
import { ApiRouter } from '../../lib/http';
import { ownerOnly } from '../../middleware/auth';
import { requireSalonAccess } from '../../middleware/salonAccess';
import { Errors } from '../../lib/errors';
import { Salon } from '../../models';
import { getSalonPlan, listPlans } from './plans.service';
import { toPlanDTO } from './business.mapper';

/** Owner view of the salon's plan (read-only; changing plans is done by the platform admin for now). */
async function getSalonPlanView(salonId: string): Promise<SalonPlanDTO> {
  const salon = await Salon.findById(salonId).select('subscription listing').lean();
  if (!salon) throw Errors.notFound('Salon');
  const [current, plans] = await Promise.all([getSalonPlan(salonId), listPlans()]);
  return {
    current: current ? toPlanDTO(current) : null,
    subscription: {
      status: salon.subscription?.status ?? 'trial',
      currentPeriodEnd: salon.subscription?.currentPeriodEnd?.toISOString() ?? null,
    },
    featuredUntil: salon.listing?.featuredUntil?.toISOString() ?? null,
    plans: plans.filter((p) => p.active),
  };
}

export const plansRouter = new ApiRouter().route({
  method: 'get',
  path: '/biz/salons/:salonId/plan',
  tag: 'Business',
  summary: "The salon's current plan and the available plans",
  secure: true,
  middleware: [...ownerOnly, requireSalonAccess('owner')],
  schemas: { params: salonParams },
  handler: ({ params }) => getSalonPlanView(params.salonId),
});
