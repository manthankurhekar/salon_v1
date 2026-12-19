import {
  ACTIVE_STATUSES,
  DEFAULT_TIMEZONE,
  todayIn,
  type createStaffBody,
  type StaffDTO,
  type staffLoginBody,
  type staffScheduleBody,
  type StaffWithClashes,
  type timeOffBody,
  type updateStaffBody,
  type WorkingDay,
} from '@salonos/shared';
import type { Types } from 'mongoose';
import type { z } from 'zod';
import { clock } from '../../lib/clock';
import { withTxn } from '../../lib/db';
import { Errors } from '../../lib/errors';
import { initialsOf, oid } from '../../lib/ids';
import type { AuthContext } from '../../middleware/auth';
import type { SalonAccess } from '../../middleware/salonAccess';
import { Appointment } from '../appointments/appointment.model';
import { hashPassword } from '../auth/auth.service';
import { assertWithinPlanLimit } from '../business/planLimits';
import { staffClashes } from '../salons/clashes';
import { Salon } from '../salons/salon.model';
import { loadClashCandidates } from '../salons/salon.queries';
import { Service } from '../services/service.model';
import { User } from '../users/user.model';
import { toStaffDTO, type StaffLike } from './staff.mapper';
import { Staff } from './staff.model';

type CreateStaffInput = z.output<typeof createStaffBody>;
type UpdateStaffInput = z.output<typeof updateStaffBody>;
type ScheduleInput = z.output<typeof staffScheduleBody>;
type TimeOffInput = z.output<typeof timeOffBody>;
type StaffLoginInput = z.output<typeof staffLoginBody>;

async function loadStaff(salonId: string, id: string): Promise<StaffLike> {
  const staff = await Staff.findOne({ _id: oid(id), salonId: oid(salonId) }).lean();
  if (!staff) throw Errors.notFound('Staff member');
  return staff as StaffLike;
}

async function salonTimezone(salonId: string): Promise<string> {
  const salon = await Salon.findById(salonId).select('timezone').lean();
  return salon?.timezone ?? DEFAULT_TIMEZONE;
}

/** Every id must be a service of THIS salon (400 otherwise). Returns unique ObjectIds. */
async function servicesOfSalon(salonId: string, ids: string[]): Promise<Types.ObjectId[]> {
  const unique = [...new Set(ids.map((s) => s.toLowerCase()))].map((s) => oid(s));
  if (!unique.length) return [];
  const found = await Service.countDocuments({ _id: { $in: unique }, salonId: oid(salonId) });
  if (found !== unique.length) {
    const message = 'Some of these services are not from this salon';
    throw Errors.validation([{ in: 'body', path: 'serviceIds', message }], message);
  }
  return unique;
}

/** A new stylist works the salon's hours; a day the salon is closed is their weekly off. */
export function workingHoursFromSalon(openingHours: Array<{ day?: number | null; open?: string | null; close?: string | null; closed?: boolean | null }>): WorkingDay[] {
  return [0, 1, 2, 3, 4, 5, 6].map((day) => {
    const d = openingHours.find((h) => h.day === day);
    const open = d && !d.closed && d.open && d.close;
    return { day, start: d?.open || '10:00', end: d?.close || '21:00', off: !open };
  });
}

/** 409 when the stylist still has bookings that hold time now or later. */
async function assertNoUpcomingBookings(staff: StaffLike): Promise<void> {
  const appts = await Appointment.find({
    salonId: oid(String(staff.salonId)),
    stylistId: oid(String(staff._id)),
    status: { $in: ACTIVE_STATUSES },
    blockEndAt: { $gt: clock.now() },
  })
    .select('startAt customer.name')
    .sort({ startAt: 1 })
    .lean();
  if (!appts.length) return;
  throw Errors.conflict(`${staff.name} has ${appts.length} upcoming booking${appts.length === 1 ? '' : 's'}. Move or cancel them first.`, {
    appointments: appts.map((a) => ({
      appointmentId: String(a._id),
      startAt: a.startAt.toISOString(),
      customerName: a.customer?.name ?? '',
      stylistName: staff.name,
    })),
  });
}

/** Owners see everyone; a staff login only ever sees its own stylist record. */
export async function listStaff(access: SalonAccess): Promise<StaffDTO[]> {
  const filter: Record<string, unknown> = { salonId: oid(access.salonId) };
  if (access.role === 'staff') filter._id = oid(access.staffId ?? '000000000000000000000000');
  const staff = await Staff.find(filter).sort({ displayOrder: 1, createdAt: 1 }).lean();
  return staff.map((s) => toStaffDTO(s as StaffLike));
}

export async function getStaff(access: SalonAccess, id: string): Promise<StaffDTO> {
  if (access.role === 'staff' && access.staffId !== id) throw Errors.forbidden('You can only see your own profile');
  return toStaffDTO(await loadStaff(access.salonId, id));
}

export async function createStaff(access: SalonAccess, auth: AuthContext, input: CreateStaffInput): Promise<StaffDTO> {
  const salonId = access.salonId;
  const salon = await Salon.findById(salonId).select('ownerId openingHours').lean();
  if (!salon) throw Errors.notFound('Salon');
  await assertWithinPlanLimit(salonId, 'maxStaff');
  const serviceIds = await servicesOfSalon(salonId, input.serviceIds);

  let userId: Types.ObjectId | null = null;
  let phone = input.phone ?? null;
  if (input.linkToMe) {
    if (auth.role !== 'owner' || String(salon.ownerId) !== auth.userId) {
      throw Errors.forbidden('Only the salon owner can add themselves as a stylist');
    }
    if (await Staff.exists({ salonId: salon._id, userId: oid(auth.userId) })) {
      throw Errors.conflict('You are already linked to a stylist profile in this salon');
    }
    userId = oid(auth.userId);
    phone ??= (await User.findById(auth.userId).select('phone').lean())?.phone ?? null;
  }

  let displayOrder = input.displayOrder;
  if (displayOrder === undefined) {
    const last = await Staff.findOne({ salonId: salon._id }).sort({ displayOrder: -1 }).select('displayOrder').lean();
    displayOrder = (last?.displayOrder ?? 0) + 1;
  }
  const workingHours = input.workingHours
    ? [...input.workingHours].sort((a, b) => a.day - b.day)
    : workingHoursFromSalon(salon.openingHours ?? []);

  const created = await Staff.create({
    salonId: salon._id,
    userId,
    name: input.name,
    initials: initialsOf(input.name),
    title: input.title ?? null,
    phone,
    serviceIds,
    workingHours,
    breaks: input.breaks ?? [],
    timeOff: [],
    active: true,
    displayOrder,
  });
  return toStaffDTO(created.toObject() as StaffLike);
}

export async function updateStaff(salonId: string, id: string, input: UpdateStaffInput): Promise<StaffDTO> {
  const current = await loadStaff(salonId, id);
  const set: Record<string, unknown> = {};
  if (input.name !== undefined) {
    set.name = input.name;
    set.initials = initialsOf(input.name);
  }
  if (input.title !== undefined) set.title = input.title;
  if (input.phone !== undefined) set.phone = input.phone;
  if (input.displayOrder !== undefined) set.displayOrder = input.displayOrder;
  if (input.serviceIds !== undefined) set.serviceIds = await servicesOfSalon(salonId, input.serviceIds);
  if (input.active !== undefined && input.active !== (current.active !== false)) {
    if (input.active) await assertWithinPlanLimit(salonId, 'maxStaff');
    else await assertNoUpcomingBookings(current);
    set.active = input.active;
  }
  if (!Object.keys(set).length) return toStaffDTO(current);
  const updated = await Staff.findOneAndUpdate({ _id: current._id }, { $set: set }, { returnDocument: 'after' }).lean();
  if (!updated) throw Errors.notFound('Staff member');
  return toStaffDTO(updated as StaffLike);
}

/** DELETE = deactivate (refused with 409 while they have upcoming bookings). */
export async function deactivateStaff(salonId: string, id: string): Promise<void> {
  await updateStaff(salonId, id, { active: false });
}

async function withClashes(salonId: string, staff: StaffLike): Promise<StaffWithClashes> {
  const [tz, candidates] = await Promise.all([salonTimezone(salonId), loadClashCandidates(salonId, clock.now(), String(staff._id))]);
  return { staff: toStaffDTO(staff), clashes: staffClashes(candidates, staff, tz) };
}

/** Weekly hours, offs and breaks. Saved as given; upcoming bookings that now clash are listed (never cancelled). */
export async function setSchedule(salonId: string, id: string, input: ScheduleInput): Promise<StaffWithClashes> {
  const workingHours = [...input.workingHours].sort((a, b) => a.day - b.day);
  const updated = await Staff.findOneAndUpdate(
    { _id: oid(id), salonId: oid(salonId) },
    { $set: { workingHours, breaks: input.breaks } },
    { returnDocument: 'after' },
  ).lean();
  if (!updated) throw Errors.notFound('Staff member');
  return withClashes(salonId, updated as StaffLike);
}

export async function addTimeOff(salonId: string, id: string, input: TimeOffInput): Promise<StaffWithClashes> {
  if (input.to < todayIn(await salonTimezone(salonId), clock.now())) {
    throw Errors.validation([{ in: 'body', path: 'to', message: 'This leave is already over' }], 'This leave is already over');
  }
  const updated = await Staff.findOneAndUpdate(
    { _id: oid(id), salonId: oid(salonId) },
    { $push: { timeOff: { from: input.from, to: input.to, reason: input.reason ?? null } } },
    { returnDocument: 'after' },
  ).lean();
  if (!updated) throw Errors.notFound('Staff member');
  return withClashes(salonId, updated as StaffLike);
}

export async function removeTimeOff(salonId: string, id: string, timeOffId: string): Promise<StaffDTO> {
  const updated = await Staff.findOneAndUpdate(
    { _id: oid(id), salonId: oid(salonId), 'timeOff._id': oid(timeOffId) },
    { $pull: { timeOff: { _id: oid(timeOffId) } } },
    { returnDocument: 'after' },
  ).lean();
  if (!updated) throw Errors.notFound('Time off');
  return toStaffDTO(updated as StaffLike);
}

/**
 * Creates a business login (role staff) for this stylist with a temporary password they must change.
 * Phone comes from the body or the stylist record (the user model needs one).
 */
export async function createStaffLogin(salonId: string, id: string, input: StaffLoginInput): Promise<StaffDTO> {
  const staff = await loadStaff(salonId, id);
  if (staff.userId) throw Errors.conflict('This stylist already has a login');
  if (staff.active === false) throw Errors.conflict('This stylist is inactive. Turn them back on first.');
  const phone = input.phone ?? staff.phone ?? null;
  if (!phone) {
    const message = 'Add a phone number for this stylist first (the login needs one)';
    throw Errors.validation([{ in: 'body', path: 'phone', message }], message);
  }
  if (await User.exists({ accountType: 'business', phone })) throw Errors.conflict('This phone number already has a business account');
  if (input.email && (await User.exists({ accountType: 'business', email: input.email }))) {
    throw Errors.conflict('This email already has a business account');
  }
  const passwordHash = await hashPassword(input.tempPassword);
  await withTxn(async (session) => {
    const [user] = await User.create(
      [
        {
          accountType: 'business',
          role: 'staff',
          salonId: oid(salonId),
          staffId: oid(String(staff._id)),
          name: staff.name,
          phone,
          email: input.email ?? null,
          passwordHash,
          mustChangePassword: true,
        },
      ],
      { session },
    );
    const linked = await Staff.updateOne(
      { _id: oid(String(staff._id)), userId: null },
      { $set: { userId: user!._id, ...(staff.phone ? {} : { phone }) } },
      { session },
    );
    if (linked.modifiedCount === 0) throw Errors.conflict('This stylist already has a login');
  });
  return toStaffDTO(await loadStaff(salonId, id));
}
