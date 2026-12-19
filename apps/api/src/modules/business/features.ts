import type { NextFunction, Request, Response } from 'express';
import { Types } from 'mongoose';
import { clock } from '../../lib/clock';
import { Errors } from '../../lib/errors';
import type { PlanDoc } from './business.models';
import { readCachedPlan, writeCachedPlan } from './planCache';
import { getSalonPlan } from './plans.service';

export { clearPlanCache, invalidateSalonPlan } from './planCache';

/** Plan features that are on/off switches. */
export type PlanFeature = 'onlineBooking' | 'whatsappReminders' | 'premiumAnalytics';

const MESSAGES: Record<PlanFeature, string> = {
  premiumAnalytics: 'Premium analytics is part of a paid plan',
  whatsappReminders: 'WhatsApp reminders are part of a paid plan',
  onlineBooking: 'Online booking is not part of this plan',
};

/** The salon's plan, cached in memory for 60 s per salon (admin changes made in this process clear it at once). */
export async function getSalonPlanCached(salonId: string): Promise<PlanDoc | null> {
  const now = clock.now().getTime();
  const hit = readCachedPlan(salonId, now);
  if (hit) return hit.plan;
  const plan = await getSalonPlan(salonId);
  writeCachedPlan(salonId, plan, now);
  return plan;
}

export async function salonHasFeature(salonId: string, feature: PlanFeature): Promise<boolean> {
  const plan = await getSalonPlanCached(salonId);
  return !!plan?.features?.[feature];
}

/**
 * Route middleware: 403 FORBIDDEN unless the salon's plan has `feature`.
 * Use AFTER requireSalonAccess (it reads the already-checked salon id from req.salonAccess).
 */
export function requireFeature(feature: PlanFeature) {
  return async (req: Request, _res: Response, next: NextFunction): Promise<void> => {
    const salonId = req.salonAccess?.salonId ?? String(req.params.salonId ?? '');
    if (!Types.ObjectId.isValid(salonId)) throw Errors.notFound('Salon');
    if (!(await salonHasFeature(salonId, feature))) throw Errors.forbidden(MESSAGES[feature]);
    next();
  };
}
