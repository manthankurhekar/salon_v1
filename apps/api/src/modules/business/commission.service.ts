import { applyBps } from '@salonos/shared';
import type { ClientSession } from 'mongoose';
import type { AppointmentDoc } from '../appointments/appointment.model';
import { Salon } from '../salons/salon.model';
import { CommissionEntry, CommissionRule, type CommissionRuleDoc } from './business.models';

const SCOPE_RANK: Record<CommissionRuleDoc['scope'], number> = { salon: 0, plan: 1, global: 2 };

/** Most specific scope first (salon > plan > global); inside one scope the newest effectiveFrom, then the newest rule. */
function compareRules(a: CommissionRuleDoc & { createdAt?: Date }, b: CommissionRuleDoc & { createdAt?: Date }): number {
  return (
    SCOPE_RANK[a.scope] - SCOPE_RANK[b.scope] ||
    b.effectiveFrom.getTime() - a.effectiveFrom.getTime() ||
    (b.createdAt?.getTime() ?? 0) - (a.createdAt?.getTime() ?? 0) ||
    String(b._id).localeCompare(String(a._id))
  );
}

/** amount = percent ? totalPaise × valueBps : valuePaise, never more than capPaise (when set). */
export function commissionAmount(rule: Pick<CommissionRuleDoc, 'type' | 'valueBps' | 'valuePaise' | 'capPaise'>, basePaise: number): number {
  const raw = rule.type === 'percent' ? applyBps(basePaise, rule.valueBps ?? 0) : (rule.valuePaise ?? 0);
  return rule.capPaise != null ? Math.min(raw, rule.capPaise) : raw;
}

/**
 * Called INSIDE the transaction that marks an appointment completed.
 * For source 'online' only: pick the most specific active rule (salon > plan > global) effective at
 * appointment.startAt and write one CommissionEntry (unique per appointment). Idempotent: calling it again
 * for the same appointment leaves the first entry as it is. No matching rule → nothing is written.
 */
export async function accrueCommission(session: ClientSession, appointment: AppointmentDoc): Promise<void> {
  if (appointment.source !== 'online' || appointment.status !== 'completed') return;
  const at = appointment.startAt;
  const salon = await Salon.findById(appointment.salonId).select('subscription.planId').session(session).lean();
  const planId = salon?.subscription?.planId ?? null;

  const scopes: Array<Record<string, unknown>> = [{ scope: 'global' }, { scope: 'salon', salonId: appointment.salonId }];
  if (planId) scopes.push({ scope: 'plan', planId });
  const rules = (await CommissionRule.find({
    active: true,
    source: 'online',
    effectiveFrom: { $lte: at },
    $and: [{ $or: [{ effectiveTo: null }, { effectiveTo: { $gt: at } }] }, { $or: scopes }],
  })
    .session(session)
    .lean()) as Array<CommissionRuleDoc & { createdAt?: Date }>;
  if (!rules.length) return;
  const rule = rules.sort(compareRules)[0]!;

  const basePaise = appointment.totalPaise;
  await CommissionEntry.updateOne(
    { appointmentId: appointment._id },
    {
      $setOnInsert: {
        salonId: appointment.salonId,
        ruleId: rule._id,
        basePaise,
        amountPaise: commissionAmount(rule, basePaise),
        status: 'accrued',
      },
    },
    { upsert: true, session },
  );
}
