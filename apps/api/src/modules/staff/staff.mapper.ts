import type { StaffDTO, StylistPublicDTO } from '@salonos/shared';
import type { Types } from 'mongoose';

export interface StaffLike {
  _id: Types.ObjectId | string;
  salonId: Types.ObjectId | string;
  userId?: Types.ObjectId | string | null;
  name: string;
  initials: string;
  title?: string | null;
  phone?: string | null;
  serviceIds?: Array<Types.ObjectId | string> | null;
  workingHours?: Array<{ day?: number | null; start?: string | null; end?: string | null; off?: boolean | null }> | null;
  breaks?: Array<{ days?: number[] | null; start?: string | null; end?: string | null; label?: string | null }> | null;
  timeOff?: Array<{ _id?: Types.ObjectId | string | null; from?: string | null; to?: string | null; reason?: string | null }> | null;
  active?: boolean | null;
  displayOrder?: number | null;
}

export function toStylistPublicDTO(s: StaffLike): StylistPublicDTO {
  return {
    id: String(s._id),
    name: s.name,
    initials: s.initials,
    title: s.title ?? null,
    serviceIds: (s.serviceIds ?? []).map(String),
  };
}

export function toStaffDTO(s: StaffLike): StaffDTO {
  return {
    ...toStylistPublicDTO(s),
    salonId: String(s.salonId),
    userId: s.userId ? String(s.userId) : null,
    phone: s.phone ?? null,
    workingHours: (s.workingHours ?? [])
      .map((d) => ({ day: d.day ?? 0, start: d.start ?? '', end: d.end ?? '', off: !!d.off }))
      .sort((a, b) => a.day - b.day),
    breaks: (s.breaks ?? []).map((b) => ({ days: [...(b.days ?? [])], start: b.start ?? '', end: b.end ?? '', label: b.label ?? 'Break' })),
    timeOff: (s.timeOff ?? [])
      .map((t) => ({ id: String(t._id ?? ''), from: t.from ?? '', to: t.to ?? '', reason: t.reason ?? null }))
      .sort((a, b) => a.from.localeCompare(b.from)),
    active: s.active !== false,
    displayOrder: s.displayOrder ?? 0,
    hasLogin: !!s.userId,
  };
}
