import type { CommissionRuleDTO, commissionRuleBody } from '@salonos/shared';
import type { z } from 'zod';
import { Errors } from '../../lib/errors';
import { Salon } from '../salons/salon.model';
import type { CommissionRulePatch } from './admin.schemas';
import { assertValueForType } from './admin.util';
import { CommissionRule, Plan, type CommissionRuleDoc } from './business.models';
import { toCommissionRuleDTO } from './business.mapper';

interface RuleShape {
  scope: 'global' | 'plan' | 'salon';
  planId: string | null;
  salonId: string | null;
  type: 'percent' | 'flat';
  valueBps: number | null;
  valuePaise: number | null;
  capPaise: number | null;
  effectiveFrom: Date;
  effectiveTo: Date | null;
}

/** Checks a whole rule (after a create or a merged PATCH) and clears ids that don't belong to its scope. */
async function normalise(r: RuleShape): Promise<RuleShape> {
  assertValueForType(r);
  if (r.effectiveTo && r.effectiveTo.getTime() <= r.effectiveFrom.getTime()) {
    throw Errors.badRequest('effectiveTo must be after effectiveFrom');
  }
  const out = { ...r };
  if (r.scope === 'plan') {
    if (!r.planId) throw Errors.badRequest('planId is required for a plan rule');
    if (!(await Plan.exists({ _id: r.planId }))) throw Errors.notFound('Plan');
    out.salonId = null;
  } else if (r.scope === 'salon') {
    if (!r.salonId) throw Errors.badRequest('salonId is required for a salon rule');
    if (!(await Salon.exists({ _id: r.salonId }))) throw Errors.notFound('Salon');
    out.planId = null;
  } else {
    out.planId = null;
    out.salonId = null;
  }
  // Keep only the value field that matches the type, so the rule can't be read two ways.
  if (r.type === 'percent') out.valuePaise = null;
  else out.valueBps = null;
  return out;
}

export async function listCommissionRules(): Promise<CommissionRuleDTO[]> {
  const docs = (await CommissionRule.find({}).sort({ createdAt: -1, _id: -1 }).lean()) as CommissionRuleDoc[];
  return docs.map(toCommissionRuleDTO);
}

export async function createCommissionRule(input: z.output<typeof commissionRuleBody>): Promise<CommissionRuleDTO> {
  const rule = await normalise({
    scope: input.scope,
    planId: input.planId ?? null,
    salonId: input.salonId ?? null,
    type: input.type,
    valueBps: input.valueBps ?? null,
    valuePaise: input.valuePaise ?? null,
    capPaise: input.capPaise ?? null,
    effectiveFrom: input.effectiveFrom,
    effectiveTo: input.effectiveTo ?? null,
  });
  const doc = await CommissionRule.create({ ...rule, source: 'online', active: input.active });
  return toCommissionRuleDTO(doc.toObject() as CommissionRuleDoc);
}

export async function updateCommissionRule(id: string, input: CommissionRulePatch): Promise<CommissionRuleDTO> {
  const cur = (await CommissionRule.findById(id).lean()) as CommissionRuleDoc | null;
  if (!cur) throw Errors.notFound('Commission rule');
  const pick = <T>(patch: T | undefined, current: T): T => (patch !== undefined ? patch : current);
  const rule = await normalise({
    scope: pick(input.scope, cur.scope),
    planId: pick(input.planId, cur.planId ? String(cur.planId) : null),
    salonId: pick(input.salonId, cur.salonId ? String(cur.salonId) : null),
    type: pick(input.type, cur.type),
    valueBps: pick(input.valueBps, cur.valueBps ?? null),
    valuePaise: pick(input.valuePaise, cur.valuePaise ?? null),
    capPaise: pick(input.capPaise, cur.capPaise ?? null),
    effectiveFrom: pick(input.effectiveFrom, cur.effectiveFrom),
    effectiveTo: pick(input.effectiveTo, cur.effectiveTo ?? null),
  });
  const doc = await CommissionRule.findByIdAndUpdate(
    id,
    { $set: { ...rule, ...(input.active !== undefined ? { active: input.active } : {}) } },
    { returnDocument: 'after', runValidators: true },
  ).lean();
  if (!doc) throw Errors.notFound('Commission rule');
  return toCommissionRuleDTO(doc as CommissionRuleDoc);
}
