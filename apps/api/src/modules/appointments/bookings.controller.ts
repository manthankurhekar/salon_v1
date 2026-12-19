import type { cancelBody, createBookingBody, idParams, myBookingsQuery, rescheduleBody } from '@salonos/shared';
import { z } from 'zod';
import { Errors } from '../../lib/errors';
import type { Ctx } from '../../lib/http';
import { User } from '../users/user.model';
import { toAppointmentDTOs } from './appointment.mapper';
import { customerCancelBooking, getAppointment, listForCustomer, rescheduleBooking } from './appointment.service';
import { createAppointment } from './booking.service';

const idempotencyKey = z.string().trim().min(8).max(100);

async function one(id: string) {
  const [dto] = await toAppointmentDTOs([await getAppointment(id, {})]);
  return dto!;
}

export async function create({ body, auth, req, res }: Ctx<{ body: typeof createBookingBody }>) {
  const user = await User.findById(auth!.userId).select('name phone').lean();
  if (!user) throw Errors.unauthenticated();
  const keyHeader = req.header('Idempotency-Key');
  const key = keyHeader ? idempotencyKey.safeParse(keyHeader) : null;
  if (key && !key.success) throw Errors.validation([{ in: 'header', path: 'Idempotency-Key', message: '8–100 characters' }]);
  const { appointment, created } = await createAppointment({
    salonId: body.salonId,
    serviceIds: body.serviceIds,
    stylist: body.stylistId,
    startAt: body.startAt,
    source: 'online',
    customer: { name: user.name || 'Customer', phone: user.phone, userId: auth!.userId },
    notes: body.notes ?? null,
    couponCode: body.couponCode ?? null,
    idempotencyKey: key?.success ? key.data : null,
    actorUserId: auth!.userId,
  });
  res.locals.status = created ? 201 : 200;
  return one(String(appointment._id));
}

export async function list({ query, auth }: Ctx<{ query: typeof myBookingsQuery }>) {
  return toAppointmentDTOs(await listForCustomer(auth!.userId, query.scope));
}

export async function get({ params, auth }: Ctx<{ params: typeof idParams }>) {
  const appt = await getAppointment(params.id, { customerUserId: auth!.userId });
  const [dto] = await toAppointmentDTOs([appt]);
  return dto!;
}

export async function cancel({ params, body, auth }: Ctx<{ params: typeof idParams; body: typeof cancelBody }>) {
  const a = await customerCancelBooking(params.id, { userId: auth!.userId, role: 'customer' }, auth!.userId, body.reason);
  return one(String(a._id));
}

export async function reschedule({ params, body, auth }: Ctx<{ params: typeof idParams; body: typeof rescheduleBody }>) {
  const a = await rescheduleBooking(
    params.id,
    { customerUserId: auth!.userId },
    { startAt: body.startAt, stylist: body.stylistId, asCustomer: true },
    { userId: auth!.userId, role: 'customer' },
  );
  return one(String(a._id));
}
