import type { AppointmentSource, AppointmentStatus } from '@salonos/shared';
import { beforeAll, describe, expect, it } from 'vitest';
import { withTxn } from '../src/lib/db';
import { Appointment, CommissionEntry, CommissionRule, Plan, Salon, type AppointmentDoc } from '../src/models';
import { accrueCommission } from '../src/modules/business/commission.service';
import { ist, makeSalonFixture, type SalonFixture } from './helpers';

async function makeAppointment(fx: SalonFixture, o: { source?: AppointmentSource; status?: AppointmentStatus; startAt?: string; totalPaise?: number } = {}) {
  const startAt = new Date(o.startAt ?? ist('2026-12-10', '11:00'));
  const total = o.totalPaise ?? 59800;
  const doc = await Appointment.create({
    salonId: fx.salonId,
    stylistId: fx.stylists.rohan,
    source: o.source ?? 'online',
    status: o.status ?? 'completed',
    customer: { name: 'Aarav K.' },
    items: [{ serviceId: fx.services.haircut, name: 'Haircut + Beard trim', durationMin: 65, pricePaise: total }],
    startAt,
    endAt: new Date(startAt.getTime() + 65 * 60_000),
    blockEndAt: new Date(startAt.getTime() + 75 * 60_000),
    totalDurationMin: 65,
    subtotalPaise: total,
    totalPaise: total,
  });
  return doc.toObject() as AppointmentDoc;
}

const accrue = (a: AppointmentDoc) => withTxn((session) => accrueCommission(session, a));
const entryOf = (a: AppointmentDoc) => CommissionEntry.findOne({ appointmentId: a._id }).lean();
const FROM = new Date('2026-01-01T00:00:00Z');

let salonRuleA: string;
let planRule: string;
let expiredSalonRuleB: string;
let globalRule: string;
let fxA: SalonFixture; // has its own salon rule (5%)
let fxB: SalonFixture; // on plan P (flat ₹30); an inactive and an expired salon rule
let fxC: SalonFixture; // salon rule 20% capped at ₹50
let fxD: SalonFixture; // nothing special → global 10%

beforeAll(async () => {
  [fxA, fxB, fxC, fxD] = await Promise.all([makeSalonFixture(), makeSalonFixture(), makeSalonFixture(), makeSalonFixture()]);
  const plan = await Plan.create({
    code: 'growth',
    name: 'Growth',
    pricePaise: 49900,
    period: 'monthly',
    features: { maxStaff: 10, maxServices: 100, onlineBooking: true, whatsappReminders: true, premiumAnalytics: false, featuredSlots: 0 },
  });
  await Salon.updateOne({ _id: fxB.salonId }, { $set: { 'subscription.planId': plan._id } });
  const rules = await CommissionRule.create([
    { scope: 'global', type: 'percent', valueBps: 1000, effectiveFrom: FROM },
    { scope: 'salon', salonId: fxA.salonId, type: 'percent', valueBps: 500, effectiveFrom: FROM },
    { scope: 'plan', planId: plan._id, type: 'flat', valuePaise: 3000, effectiveFrom: FROM },
    { scope: 'salon', salonId: fxB.salonId, type: 'percent', valueBps: 9000, effectiveFrom: FROM, active: false },
    { scope: 'salon', salonId: fxB.salonId, type: 'percent', valueBps: 8000, effectiveFrom: FROM, effectiveTo: new Date('2026-06-01T00:00:00Z') },
    { scope: 'salon', salonId: fxC.salonId, type: 'percent', valueBps: 2000, capPaise: 5000, effectiveFrom: FROM },
  ]);
  const ruleIds = rules.map((r) => String(r._id));
  [globalRule, salonRuleA, planRule, expiredSalonRuleB] = [ruleIds[0]!, ruleIds[1]!, ruleIds[2]!, ruleIds[4]!];
});

describe('accrueCommission', () => {
  it('a salon rule beats the global rule', async () => {
    const a = await makeAppointment(fxA);
    await accrue(a);
    expect(await entryOf(a)).toMatchObject({ amountPaise: 2990, basePaise: 59800, status: 'accrued' }); // 5% of 59800
    expect(String((await entryOf(a))!.ruleId)).toBe(salonRuleA);
    expect(String((await entryOf(a))!.salonId)).toBe(fxA.salonId);
  });

  it('a plan rule beats the global rule; inactive and expired salon rules are ignored', async () => {
    const a = await makeAppointment(fxB);
    await accrue(a);
    expect(await entryOf(a)).toMatchObject({ amountPaise: 3000 });
    expect(String((await entryOf(a))!.ruleId)).toBe(planRule);
  });

  it('uses the rule that was in effect at the appointment start time', async () => {
    const a = await makeAppointment(fxB, { startAt: ist('2026-03-01', '11:00') });
    await accrue(a);
    expect(await entryOf(a)).toMatchObject({ amountPaise: 47840 }); // 80% of 59800, from the then-active salon rule
    expect(String((await entryOf(a))!.ruleId)).toBe(expiredSalonRuleB);
  });

  it('caps the amount at capPaise', async () => {
    const a = await makeAppointment(fxC);
    await accrue(a);
    expect(await entryOf(a)).toMatchObject({ amountPaise: 5000 }); // 20% = 11960 → capped
  });

  it('falls back to the global rule', async () => {
    const a = await makeAppointment(fxD, { totalPaise: 39900 });
    await accrue(a);
    expect(await entryOf(a)).toMatchObject({ amountPaise: 3990, basePaise: 39900 });
    expect(String((await entryOf(a))!.ruleId)).toBe(globalRule);
  });

  it('is idempotent: calling twice (even at the same moment) makes one entry', async () => {
    const a = await makeAppointment(fxD);
    await accrue(a);
    await accrue(a);
    expect(await CommissionEntry.countDocuments({ appointmentId: a._id })).toBe(1);
    const b = await makeAppointment(fxA);
    await Promise.all([accrue(b), accrue(b), accrue(b)]);
    expect(await CommissionEntry.countDocuments({ appointmentId: b._id })).toBe(1);
    expect(await entryOf(b)).toMatchObject({ amountPaise: 2990 });
  });

  it('writes nothing for walk-ins, owner bookings, unfinished bookings, or when no rule applies', async () => {
    const cases = [
      await makeAppointment(fxD, { source: 'walkin' }),
      await makeAppointment(fxD, { source: 'owner' }),
      await makeAppointment(fxD, { status: 'confirmed' }),
      await makeAppointment(fxD, { status: 'no_show' }),
      await makeAppointment(fxD, { startAt: ist('2025-06-01', '11:00') }), // before every rule
    ];
    for (const a of cases) await accrue(a);
    expect(await CommissionEntry.countDocuments({ appointmentId: { $in: cases.map((a) => a._id) } })).toBe(0);
  });
});
