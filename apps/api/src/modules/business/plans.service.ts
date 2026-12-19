import type { PlanDTO, planBody } from '@salonos/shared';
import { addMonths, addYears } from 'date-fns';
import { Types } from 'mongoose';
import type { z } from 'zod';
import { clock } from '../../lib/clock';
import { Errors } from '../../lib/errors';
import { Salon } from '../salons/salon.model';
import type { PlanPatch } from './admin.schemas';
import { conflictOnDuplicate } from './admin.util';
import { Plan, type PlanDoc } from './business.models';
import { toPlanDTO } from './business.mapper';
import { clearPlanCache, invalidateSalonPlan } from './planCache';

/**
 * The salon's current plan (salon.subscription.planId → Plan), read fresh from the database.
 * null when the salon doesn't exist or has no plan. The plan is returned even if it was later made inactive,
 * because the salon is still on it.
 */
export async function getSalonPlan(salonId: string): Promise<PlanDoc | null> {
  if (!Types.ObjectId.isValid(salonId)) return null;
  const salon = await Salon.findById(salonId).select('subscription.planId').lean();
  const planId = salon?.subscription?.planId;
  if (!planId) return null;
  return (await Plan.findById(planId).lean()) as PlanDoc | null;
}

export async function listPlans(): Promise<PlanDTO[]> {
  const plans = (await Plan.find({}).sort({ sortOrder: 1, pricePaise: 1, _id: 1 }).lean()) as PlanDoc[];
  return plans.map(toPlanDTO);
}

export async function createPlan(input: z.output<typeof planBody>): Promise<PlanDTO> {
  const doc = await conflictOnDuplicate('A plan with this code already exists', () => Plan.create(input));
  return toPlanDTO(doc.toObject() as PlanDoc);
}

export async function updatePlan(id: string, input: PlanPatch): Promise<PlanDTO> {
  const { features, ...rest } = input;
  const set: Record<string, unknown> = { ...rest };
  for (const [k, v] of Object.entries(features ?? {})) set[`features.${k}`] = v;
  const doc = await conflictOnDuplicate('A plan with this code already exists', () =>
    Plan.findByIdAndUpdate(id, { $set: set }, { returnDocument: 'after', runValidators: true }).lean(),
  );
  if (!doc) throw Errors.notFound('Plan');
  // Feature flags may have changed for every salon on this plan.
  clearPlanCache();
  return toPlanDTO(doc as PlanDoc);
}

export interface SalonSubscriptionResult {
  salonId: string;
  planCode: string;
  status: 'trial' | 'active';
  currentPeriodEnd: string;
}

/**
 * Puts a salon on a plan. A plan with trialDays > 0 starts a trial ending now + trialDays;
 * otherwise the subscription is active for one period (1 month or 1 year).
 */
export async function setSalonSubscription(salonId: string, planCode: string): Promise<SalonSubscriptionResult> {
  const plan = (await Plan.findOne({ code: planCode }).lean()) as PlanDoc | null;
  if (!plan) throw Errors.notFound('Plan');
  if (plan.active === false) throw Errors.badRequest('This plan is not active');
  const now = clock.now();
  const trialDays = plan.trialDays ?? 0;
  const status = trialDays > 0 ? 'trial' : 'active';
  const currentPeriodEnd =
    trialDays > 0 ? new Date(now.getTime() + trialDays * 86_400_000) : plan.period === 'yearly' ? addYears(now, 1) : addMonths(now, 1);
  const salon = await Salon.findByIdAndUpdate(
    salonId,
    { $set: { 'subscription.planId': plan._id, 'subscription.status': status, 'subscription.currentPeriodEnd': currentPeriodEnd } },
    { returnDocument: 'after' },
  )
    .select('_id')
    .lean();
  if (!salon) throw Errors.notFound('Salon');
  invalidateSalonPlan(salonId);
  return { salonId, planCode: plan.code, status, currentPeriodEnd: currentPeriodEnd.toISOString() };
}
