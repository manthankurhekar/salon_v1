import type { appointmentsListQuery, cancelBody, ownerCreateAppointmentBody, ownerRescheduleBody, salonItemParams, salonParams } from '@salonos/shared';
import type { Ctx } from '../../lib/http';
import { toAppointmentDTOs } from './appointment.mapper';
import * as svc from './appointment.service';
import { createAppointment } from './booking.service';

type ItemCtx = Ctx<{ params: typeof salonItemParams }>;

function actorOf(ctx: { auth: Ctx<object>['auth']; salon: Ctx<object>['salon'] }): svc.Actor {
  return { userId: ctx.auth!.userId, role: ctx.salon!.role };
}

/** Owner: whole salon. Staff: only their own bookings. */
function scopeOf(ctx: { salon: Ctx<object>['salon'] }): svc.Scope {
  const s = ctx.salon!;
  return s.role === 'staff' ? { salonId: s.salonId, stylistId: s.staffId! } : { salonId: s.salonId };
}

async function dto(id: string, scope: svc.Scope) {
  const [d] = await toAppointmentDTOs([await svc.getAppointment(id, scope)]);
  return d!;
}

export async function list(ctx: Ctx<{ params: typeof salonParams; query: typeof appointmentsListQuery }>) {
  const s = ctx.salon!;
  return toAppointmentDTOs(await svc.listForSalon(s.salonId, ctx.query, s.timezone, s.role === 'staff' ? s.staffId : null));
}

export const get = (ctx: ItemCtx) => dto(ctx.params.id, scopeOf(ctx));

export async function create(ctx: Ctx<{ params: typeof salonParams; body: typeof ownerCreateAppointmentBody }>) {
  const { appointment } = await createAppointment({
    salonId: ctx.salon!.salonId,
    serviceIds: ctx.body.serviceIds,
    stylist: ctx.body.stylistId,
    startAt: ctx.body.startAt,
    source: 'owner',
    customer: { name: ctx.body.customer.name, phone: ctx.body.customer.phone ?? null, userId: null },
    notes: ctx.body.notes ?? null,
    actorUserId: ctx.auth!.userId,
    overrideRules: ctx.body.overrideRules,
  });
  return dto(String(appointment._id), { salonId: ctx.salon!.salonId });
}

export const accept = async (ctx: ItemCtx) => dto(String((await svc.acceptBooking(ctx.params.id, actorOf(ctx), scopeOf(ctx)))._id), scopeOf(ctx));
export const start = async (ctx: ItemCtx) => dto(String((await svc.startBooking(ctx.params.id, actorOf(ctx), scopeOf(ctx)))._id), scopeOf(ctx));
export const complete = async (ctx: ItemCtx) => dto(String((await svc.completeBooking(ctx.params.id, actorOf(ctx), scopeOf(ctx)))._id), scopeOf(ctx));
export const noShow = async (ctx: ItemCtx) => dto(String((await svc.noShowBooking(ctx.params.id, actorOf(ctx), scopeOf(ctx)))._id), scopeOf(ctx));

export async function reject(ctx: Ctx<{ params: typeof salonItemParams; body: typeof cancelBody }>) {
  const a = await svc.rejectBooking(ctx.params.id, actorOf(ctx), scopeOf(ctx), ctx.body.reason);
  return dto(String(a._id), scopeOf(ctx));
}

export async function cancel(ctx: Ctx<{ params: typeof salonItemParams; body: typeof cancelBody }>) {
  const a = await svc.salonCancelBooking(ctx.params.id, actorOf(ctx), scopeOf(ctx), ctx.body.reason);
  return dto(String(a._id), scopeOf(ctx));
}

export async function reschedule(ctx: Ctx<{ params: typeof salonItemParams; body: typeof ownerRescheduleBody }>) {
  const a = await svc.rescheduleBooking(
    ctx.params.id,
    scopeOf(ctx),
    { startAt: ctx.body.startAt, stylist: ctx.body.stylistId, overrideRules: ctx.body.overrideRules, asCustomer: false },
    actorOf(ctx),
  );
  return dto(String(a._id), scopeOf(ctx));
}
