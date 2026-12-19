import { Errors } from '../../lib/errors';
import { oid } from '../../lib/ids';
import { Salon } from '../salons/salon.model';
import { Service } from '../services/service.model';
import { Staff } from '../staff/staff.model';
import { Plan } from './business.models';

export type PlanLimit = 'maxStaff' | 'maxServices';

const WHAT: Record<PlanLimit, string> = { maxStaff: 'active staff members', maxServices: 'active services' };

/**
 * Call before adding (or re-activating) one more staff member / service. If the salon is on a plan, the
 * new active count must stay within the plan's limit, else 403. No plan (or plan not found) = no limit.
 * A negative limit is read as "unlimited".
 */
export async function assertWithinPlanLimit(salonId: string, limit: PlanLimit): Promise<void> {
  const salon = await Salon.findById(salonId).select('subscription.planId').lean();
  const planId = salon?.subscription?.planId;
  if (!planId) return;
  const plan = await Plan.findById(planId).select('features').lean();
  const max = plan?.features?.[limit];
  if (typeof max !== 'number' || max < 0) return;
  const filter = { salonId: oid(salonId), active: true };
  const active = limit === 'maxStaff' ? await Staff.countDocuments(filter) : await Service.countDocuments(filter);
  if (active + 1 > max) {
    throw Errors.forbidden(`Your plan allows up to ${max} ${WHAT[limit]}. Upgrade your plan to add more.`);
  }
}
