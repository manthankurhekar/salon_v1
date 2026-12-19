import {
  todayIn,
  type createSalonBody,
  type CreateSalonResponse,
  type holidayBody,
  type OwnerSalonDTO,
  type salonHoursBody,
  type SalonWithClashes,
  type updateSalonBody,
} from '@salonos/shared';
import { Types } from 'mongoose';
import type { z } from 'zod';
import { clock } from '../../lib/clock';
import { isDuplicateOn, withTxn } from '../../lib/db';
import { Errors } from '../../lib/errors';
import { oid, slugify } from '../../lib/ids';
import { ACCESS_TTL_SECONDS, signAccessToken } from '../../middleware/auth';
import { Plan } from '../business/business.models';
import { Service } from '../services/service.model';
import { Staff } from '../staff/staff.model';
import { User } from '../users/user.model';
import { salonClashes } from './clashes';
import { buildSearchKeywords, escapeRegex, orderCategories } from './salon.derived';
import { defaultOpeningHours } from './salon.hours';
import { toOwnerSalonDTO, type PublishChecklist, type SalonLike } from './salon.mapper';
import { Salon } from './salon.model';
import { loadClashCandidates } from './salon.queries';

type CreateSalonInput = z.output<typeof createSalonBody>;
type UpdateSalonInput = z.output<typeof updateSalonBody>;
type HoursInput = z.output<typeof salonHoursBody>;
type HolidayInput = z.output<typeof holidayBody>;

const SLUG_INDEX = 'uniq_slug';

function point(loc: { lat: number; lng: number }) {
  return { type: 'Point' as const, coordinates: [loc.lng, loc.lat] };
}

/** First 3 letters of the name, upper-cased ("Luxe & Co." → "LUX"). */
export function invoicePrefixOf(name: string): string {
  const letters = name.replace(/[^A-Za-z]/g, '').slice(0, 3).toUpperCase();
  return letters || 'INV';
}

/** slugify(name + area); "-2", "-3", … when that slug is already taken. */
async function nextFreeSlug(name: string, area: string): Promise<string> {
  const base = slugify(`${name} ${area}`) || 'salon';
  const taken = await Salon.find({ slug: { $regex: `^${escapeRegex(base)}(-\\d+)?$` } })
    .select('slug')
    .lean();
  const used = new Set(taken.map((s) => s.slug));
  if (!used.has(base)) return base;
  for (let n = 2; ; n += 1) {
    const candidate = `${base}-${n}`;
    if (!used.has(candidate)) return candidate;
  }
}

export async function publishChecklistOf(salon: SalonLike): Promise<PublishChecklist> {
  const [services, staff] = await Promise.all([
    Service.exists({ salonId: salon._id, active: true }),
    Staff.exists({ salonId: salon._id, active: true }),
  ]);
  return {
    hours: (salon.openingHours ?? []).some((d) => !d.closed && !!d.open && !!d.close),
    location: (salon.location?.coordinates?.length ?? 0) === 2,
    services: !!services,
    staff: !!staff,
  };
}

async function ownerView(salon: SalonLike): Promise<OwnerSalonDTO> {
  return toOwnerSalonDTO(salon, await publishChecklistOf(salon), clock.now());
}

async function loadSalon(salonId: string): Promise<SalonLike> {
  const salon = await Salon.findById(salonId).lean();
  if (!salon) throw Errors.notFound('Salon');
  return salon as SalonLike;
}

async function activeServiceNames(salonId: string): Promise<string[]> {
  const services = await Service.find({ salonId: oid(salonId), active: true }).select('name').lean();
  return services.map((s) => s.name);
}

/**
 * Registers the owner's salon as a draft. One salon per owner: the owner's user row is claimed inside the same
 * transaction as the insert, so two requests at the same moment can't create two salons.
 * Returns a fresh access token that carries the new salonId.
 */
export async function createSalon(ownerUserId: string, input: CreateSalonInput): Promise<CreateSalonResponse> {
  const owner = await User.findById(ownerUserId).select('role salonId staffId').lean();
  if (!owner || owner.role !== 'owner') throw Errors.forbidden();
  const alreadyHasOne = () => Errors.conflict('You already have a salon. One salon per owner for now.');
  if (owner.salonId || (await Salon.exists({ ownerId: owner._id }))) throw alreadyHasOne();

  const salonId = new Types.ObjectId();
  const categories = orderCategories(input.categories ?? []);
  const freePlan = await Plan.findOne({ code: 'free', active: true }).select('_id').lean();
  const base = {
    _id: salonId,
    ownerId: owner._id,
    name: input.name,
    description: input.description ?? null,
    phone: input.phone,
    address: input.address,
    ...(input.location ? { location: point(input.location) } : {}),
    openingHours: defaultOpeningHours(),
    holidays: [],
    categories,
    searchKeywords: buildSearchKeywords(input.name, [], categories),
    invoicePrefix: invoicePrefixOf(input.name),
    status: 'draft' as const,
    subscription: { planId: freePlan?._id ?? null, status: 'active' as const, currentPeriodEnd: null },
  };

  // A slug taken between our check and the insert only makes us pick the next suffix.
  for (let attempt = 0; ; attempt += 1) {
    const slug = await nextFreeSlug(input.name, input.address.area);
    try {
      await withTxn(async (session) => {
        const claim = await User.updateOne({ _id: owner._id, salonId: null }, { $set: { salonId } }, { session });
        if (claim.modifiedCount === 0) throw alreadyHasOne();
        await Salon.create([{ ...base, slug }], { session });
      });
      break;
    } catch (e) {
      if (!isDuplicateOn(e, SLUG_INDEX) || attempt >= 4) throw e;
    }
  }

  const accessToken = signAccessToken({
    userId: String(owner._id),
    role: 'owner',
    accountType: 'business',
    salonId: String(salonId),
    staffId: owner.staffId ? String(owner.staffId) : null,
  });
  return { salon: await ownerView(await loadSalon(String(salonId))), accessToken, expiresIn: ACCESS_TTL_SECONDS };
}

export async function getOwnerSalon(salonId: string): Promise<OwnerSalonDTO> {
  return ownerView(await loadSalon(salonId));
}

/** Profile, address, location, settings (settings merge key by key). Keywords follow name/category changes. */
export async function updateSalon(salonId: string, input: UpdateSalonInput): Promise<OwnerSalonDTO> {
  const current = await loadSalon(salonId);
  const set: Record<string, unknown> = {};
  if (input.name !== undefined) set.name = input.name;
  if (input.description !== undefined) set.description = input.description;
  if (input.phone !== undefined) set.phone = input.phone;
  if (input.address !== undefined) set.address = input.address;
  if (input.location !== undefined) set.location = point(input.location);
  if (input.categories !== undefined) set.categories = orderCategories(input.categories);
  for (const [k, v] of Object.entries(input.settings ?? {})) {
    if (v !== undefined) set[`settings.${k}`] = v;
  }
  const nameChanged = input.name !== undefined && input.name !== current.name;
  if (nameChanged || input.categories !== undefined) {
    set.searchKeywords = buildSearchKeywords(
      input.name ?? current.name,
      await activeServiceNames(salonId),
      (set.categories as string[] | undefined) ?? current.categories ?? [],
    );
  }
  if (Object.keys(set).length) await Salon.updateOne({ _id: current._id }, { $set: set });
  return getOwnerSalon(salonId);
}

/** Replaces the weekly hours, then lists upcoming bookings that now fall outside them (never cancels). */
export async function setOpeningHours(salonId: string, input: HoursInput): Promise<SalonWithClashes> {
  const openingHours = [...input.openingHours].sort((a, b) => a.day - b.day);
  const updated = await Salon.findOneAndUpdate({ _id: oid(salonId) }, { $set: { openingHours } }, { returnDocument: 'after' }).lean();
  if (!updated) throw Errors.notFound('Salon');
  return withClashes(updated as SalonLike);
}

/** Adds a whole-day closure. The same date twice is refused. */
export async function addHoliday(salonId: string, input: HolidayInput): Promise<SalonWithClashes> {
  const salon = await loadSalon(salonId);
  if (input.date < todayIn(salon.timezone ?? 'Asia/Kolkata', clock.now())) {
    throw Errors.validation([{ in: 'body', path: 'date', message: 'This date is in the past' }], 'This date is in the past');
  }
  const updated = await Salon.findOneAndUpdate(
    { _id: oid(salonId), 'holidays.date': { $ne: input.date } },
    { $push: { holidays: { $each: [{ date: input.date, reason: input.reason ?? null }], $sort: { date: 1 } } } },
    { returnDocument: 'after' },
  ).lean();
  if (!updated) throw Errors.conflict(`${input.date} is already a holiday`);
  return withClashes(updated as SalonLike);
}

export async function removeHoliday(salonId: string, date: string): Promise<OwnerSalonDTO> {
  const res = await Salon.updateOne({ _id: oid(salonId), 'holidays.date': date }, { $pull: { holidays: { date } } });
  if (res.matchedCount === 0) throw Errors.notFound('Holiday');
  return getOwnerSalon(salonId);
}

/** Goes live when the checklist is complete; otherwise 400 with the missing items in details. */
export async function publishSalon(salonId: string): Promise<OwnerSalonDTO> {
  const salon = await loadSalon(salonId);
  if (salon.status === 'suspended') throw Errors.forbidden('This salon is suspended. Please contact support.');
  const checklist = await publishChecklistOf(salon);
  const missing = (Object.keys(checklist) as Array<keyof PublishChecklist>).filter((k) => !checklist[k]);
  if (missing.length) {
    throw Errors.validation(missing, `Before publishing, please add: ${missing.join(', ')}`);
  }
  if (salon.status !== 'active') await Salon.updateOne({ _id: salon._id }, { $set: { status: 'active' } });
  return getOwnerSalon(salonId);
}

async function withClashes(salon: SalonLike): Promise<SalonWithClashes> {
  const now = clock.now();
  const tz = salon.timezone ?? 'Asia/Kolkata';
  const candidates = await loadClashCandidates(salon._id, now);
  return { salon: await ownerView(salon), clashes: salonClashes(candidates, salon, tz) };
}
