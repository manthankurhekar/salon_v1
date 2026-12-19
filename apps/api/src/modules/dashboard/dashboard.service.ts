import { todayIn, type CalendarDTO, type DashboardDTO } from '@salonos/shared';
import { Types } from 'mongoose';
import { clock } from '../../lib/clock';
import { Appointment, type AppointmentDoc } from '../appointments/appointment.model';
import { toAppointmentDTOs } from '../appointments/appointment.mapper';
import { computeDay } from '../scheduling/engine';
import { dayBounds, getActiveStylists, getSalonById, toEngineSalon, toEngineStylist } from '../scheduling/loaders';

const HIDDEN: string[] = ['cancelled', 'rejected', 'expired'];

export async function getDashboard(salonId: string, dateIn: string | undefined, staffId: string | null): Promise<DashboardDTO> {
  const salon = await getSalonById(salonId);
  const now = clock.now();
  const date = dateIn ?? todayIn(salon.timezone, now);
  const { start, end } = dayBounds(date, salon.timezone);
  const scope: Record<string, unknown> = { salonId: new Types.ObjectId(salonId) };
  if (staffId) scope.stylistId = new Types.ObjectId(staffId);

  const [today, pending] = await Promise.all([
    Appointment.find({ ...scope, startAt: { $gte: start, $lt: end } }).sort({ startAt: 1 }).lean() as Promise<AppointmentDoc[]>,
    Appointment.find({ ...scope, status: 'pending', startAt: { $gte: now } }).sort({ startAt: 1 }).limit(20).lean() as Promise<AppointmentDoc[]>,
  ]);
  const live = today.filter((a) => !HIDDEN.includes(a.status));
  const upcoming = live.filter((a) => ['confirmed', 'in_progress'].includes(a.status) && a.blockEndAt.getTime() > now.getTime()).slice(0, 20);

  const [pendingDTOs, upcomingDTOs] = await Promise.all([toAppointmentDTOs(pending), toAppointmentDTOs(upcoming)]);
  return {
    date,
    timezone: salon.timezone,
    salonName: salon.name,
    revenuePaise: live.filter((a) => a.status === 'completed').reduce((sum, a) => sum + a.totalPaise, 0),
    counts: {
      appointments: live.length,
      walkins: live.filter((a) => a.source === 'walkin').length,
      completed: live.filter((a) => a.status === 'completed').length,
      pending: pending.length,
    },
    pending: pendingDTOs,
    upcoming: upcomingDTOs,
  };
}

export async function getCalendar(salonId: string, dateIn: string | undefined, stylistFilter: string | undefined, staffId: string | null): Promise<CalendarDTO> {
  const salon = await getSalonById(salonId);
  const now = clock.now();
  const date = dateIn ?? todayIn(salon.timezone, now);
  const { start, end } = dayBounds(date, salon.timezone);
  let stylists = await getActiveStylists(salonId);
  if (staffId) stylists = stylists.filter((s) => String(s._id) === staffId);
  else if (stylistFilter) stylists = stylists.filter((s) => String(s._id) === stylistFilter);

  const day = computeDay({
    date,
    now,
    salon: toEngineSalon(salon),
    stylists: stylists.map(toEngineStylist),
    occupied: new Map(),
    serviceIds: [],
    totalDurationMin: 15,
    leadTimeMin: 0,
  });
  const filter: Record<string, unknown> = {
    salonId: new Types.ObjectId(salonId),
    stylistId: { $in: stylists.map((s) => s._id) },
    startAt: { $gte: start, $lt: end },
    status: { $nin: HIDDEN },
  };
  const appts = (await Appointment.find(filter)
    .sort({ startAt: 1 })
    .lean()) as AppointmentDoc[];
  const dtos = await toAppointmentDTOs(appts);

  const windows = day.stylists.filter((s) => s.window).map((s) => s.window!);
  return {
    date,
    timezone: salon.timezone,
    dayStart: day.salonWindow?.start.toISOString() ?? (windows.length ? new Date(Math.min(...windows.map((w) => w.start.getTime()))).toISOString() : null),
    dayEnd: day.salonWindow?.end.toISOString() ?? (windows.length ? new Date(Math.max(...windows.map((w) => w.end.getTime()))).toISOString() : null),
    closedReason: day.closedReason === 'holiday' || day.closedReason === 'closed' ? day.closedReason : null,
    stylists: stylists.map((s, i) => {
      const sd = day.stylists[i]!;
      return {
        stylistId: String(s._id),
        name: s.name,
        initials: s.initials,
        working: sd.working,
        windows: sd.window ? [{ start: sd.window.start.toISOString(), end: sd.window.end.toISOString() }] : [],
        breaks: sd.breaks.map((b) => ({ start: b.start.toISOString(), end: b.end.toISOString(), label: b.label })),
        appointments: dtos.filter((d) => d.stylistId === String(s._id)),
      };
    }),
  };
}
