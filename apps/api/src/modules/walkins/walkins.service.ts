import { ceilToSlot, todayIn, utcToZoned, type WalkinOptionDTO, type WalkinOptionsDTO } from '@salonos/shared';
import { clock } from '../../lib/clock';
import { Errors } from '../../lib/errors';
import { toAppointmentDTOs } from '../appointments/appointment.mapper';
import { createAppointment } from '../appointments/booking.service';
import { computeDay, nextGap } from '../scheduling/engine';
import { dayBounds, getActiveStylists, getSalonById, loadOccupied, loadServices, toEngineSalon, toEngineStylist } from '../scheduling/loaders';

const RANK: Record<WalkinOptionDTO['state'], number> = { fits: 0, short: 1, full: 2, off: 3, ineligible: 4 };

/** "Who fits" cards for the Add walk-in screen (design 3.5). Same engine as online bookings, lead time 0. */
export async function getWalkinOptions(salonId: string, serviceIds: string[]): Promise<WalkinOptionsDTO> {
  const salon = await getSalonById(salonId);
  const services = await loadServices(salonId, serviceIds);
  const stylists = await getActiveStylists(salonId);
  const now = clock.now();
  const date = todayIn(salon.timezone, now);
  const { start, end } = dayBounds(date, salon.timezone);
  const occupied = await loadOccupied(stylists.map((s) => String(s._id)), start, end);
  const day = computeDay({
    date,
    now,
    salon: toEngineSalon(salon),
    stylists: stylists.map(toEngineStylist),
    occupied,
    serviceIds,
    totalDurationMin: services.totalDurationMin,
    leadTimeMin: 0,
  });

  const options: WalkinOptionDTO[] = stylists.map((s, i) => {
    const sd = day.stylists[i]!;
    const base = { stylistId: String(s._id), name: s.name, initials: s.initials };
    if (!sd.eligible) {
      const own = new Set((s.serviceIds ?? []).map(String));
      const missing = services.items.filter((it) => !own.has(String(it.serviceId))).map((it) => it.name);
      return { ...base, state: 'ineligible', freeFrom: null, gapMin: null, fitsAt: null, missingServiceNames: missing };
    }
    if (!sd.working) return { ...base, state: 'off', freeFrom: null, gapMin: null, fitsAt: null, missingServiceNames: [] };
    const gap = nextGap(sd, day.earliest);
    const fitsAt = sd.starts[0] ?? null;
    if (!gap) return { ...base, state: 'full', freeFrom: null, gapMin: null, fitsAt: null, missingServiceNames: [] };
    const fitsNow = fitsAt !== null && fitsAt === gap.start.getTime();
    return {
      ...base,
      state: fitsNow ? 'fits' : 'short',
      freeFrom: gap.start.toISOString(),
      gapMin: gap.minutes,
      fitsAt: fitsAt !== null ? new Date(fitsAt).toISOString() : null,
      missingServiceNames: [],
    };
  });

  options.sort((a, b) => {
    if (RANK[a.state] !== RANK[b.state]) return RANK[a.state] - RANK[b.state];
    const ka = a.state === 'fits' ? a.freeFrom : a.fitsAt;
    const kb = b.state === 'fits' ? b.freeFrom : b.fitsAt;
    if (ka && kb) return ka.localeCompare(kb);
    return ka ? -1 : kb ? 1 : 0;
  });

  return {
    date,
    timezone: salon.timezone,
    totalDurationMin: services.totalDurationMin,
    blocksNeeded: day.need,
    totalPaise: services.subtotalPaise,
    earliest: ceilToSlot(now).toISOString(),
    options,
  };
}

/** Creates the walk-in and reserves the slot right away (confirmed, source walkin). */
export async function createWalkin(
  salonId: string,
  input: { customer: { name: string; phone?: string }; serviceIds: string[]; stylistId: string; startAt?: Date; notes?: string },
  actorUserId: string,
) {
  const salon = await getSalonById(salonId);
  let startAt = input.startAt;
  if (!startAt) {
    const opts = await getWalkinOptions(salonId, input.serviceIds);
    const o = opts.options.find((x) => x.stylistId === input.stylistId);
    if (!o) throw Errors.notFound('Stylist');
    if (o.state === 'ineligible') throw Errors.badRequest(`${o.name} doesn't do ${o.missingServiceNames.join(', ')}`);
    if (!o.fitsAt) throw Errors.conflict(`${o.name} has no free time today that fits these services`);
    startAt = new Date(o.fitsAt);
  }
  if (utcToZoned(startAt, salon.timezone).date !== todayIn(salon.timezone, clock.now())) {
    throw Errors.badRequest('A walk-in is for today. Use a normal booking for another day.');
  }
  const { appointment } = await createAppointment({
    salonId,
    serviceIds: input.serviceIds,
    stylist: input.stylistId,
    startAt,
    source: 'walkin',
    customer: { name: input.customer.name, phone: input.customer.phone ?? null, userId: null },
    notes: input.notes ?? null,
    actorUserId,
  });
  const [dto] = await toAppointmentDTOs([appointment]);
  return dto!;
}
