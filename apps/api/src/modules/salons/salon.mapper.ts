import {
  DEFAULT_TIMEZONE,
  type Holiday,
  type OpeningHoursDay,
  type OwnerSalonDTO,
  type ReviewDTO,
  type SalonCard,
  type SalonDetail,
  type SalonSettings,
  type SalonStatus,
  type ServiceCategory,
} from '@salonos/shared';
import type { Types } from 'mongoose';
import { openStatus, type HolidayLike, type HoursDayLike } from './salon.hours';

/** The salon fields the mappers read. Lean docs and aggregation results both fit this shape. */
export interface SalonLike {
  _id: Types.ObjectId | string;
  ownerId?: Types.ObjectId | string | null;
  name: string;
  slug: string;
  description?: string | null;
  phone?: string | null;
  address?: { line1?: string | null; area?: string | null; city?: string | null; state?: string | null; pincode?: string | null } | null;
  location?: { type?: string | null; coordinates?: number[] | null } | null;
  timezone?: string | null;
  openingHours?: HoursDayLike[] | null;
  holidays?: HolidayLike[] | null;
  settings?: Partial<Record<keyof SalonSettings, number | boolean | null>> | null;
  categories?: string[] | null;
  photos?: string[] | null;
  priceFromPaise?: number | null;
  ratingAvg?: number | null;
  ratingCount?: number | null;
  status?: string | null;
  listing?: { featuredUntil?: Date | null } | null;
  /** set by $geoNear */
  distanceMeters?: number | null;
}

export interface LatLng {
  lat: number;
  lng: number;
}

/** Same Earth radius MongoDB uses for spherical $geoNear, so both ways give the same numbers. */
const EARTH_RADIUS_M = 6378100;

export function haversineMeters(a: LatLng, b: LatLng): number {
  const rad = (d: number) => (d * Math.PI) / 180;
  const dLat = rad(b.lat - a.lat);
  const dLng = rad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function salonLatLng(s: Pick<SalonLike, 'location'>): LatLng | null {
  const c = s.location?.coordinates;
  return c && c.length === 2 && typeof c[0] === 'number' && typeof c[1] === 'number' ? { lat: c[1], lng: c[0] } : null;
}

/** meters → km with one decimal (1234 m → 1.2) */
export function metersToKm(m: number): number {
  return Math.round(m / 100) / 10;
}

function distanceKmOf(s: SalonLike, near: LatLng | null | undefined): number | null {
  if (typeof s.distanceMeters === 'number') return metersToKm(s.distanceMeters);
  const at = salonLatLng(s);
  return near && at ? metersToKm(haversineMeters(near, at)) : null;
}

export function isFeatured(s: Pick<SalonLike, 'listing'>, now: Date): boolean {
  const until = s.listing?.featuredUntil;
  return !!until && new Date(until).getTime() > now.getTime();
}

export function toSalonCard(s: SalonLike, opts: { now: Date; near?: LatLng | null }): SalonCard {
  return {
    id: String(s._id),
    slug: s.slug,
    name: s.name,
    area: s.address?.area ?? '',
    city: s.address?.city ?? '',
    ratingAvg: s.ratingAvg ?? 0,
    ratingCount: s.ratingCount ?? 0,
    distanceKm: distanceKmOf(s, opts.near),
    priceFromPaise: s.priceFromPaise ?? null,
    photoUrl: s.photos?.[0] ?? null,
    categories: (s.categories ?? []) as ServiceCategory[],
    featured: isFeatured(s, opts.now),
  };
}

export function toSettings(s: SalonLike): SalonSettings {
  const st = s.settings ?? {};
  const num = (v: unknown, d: number) => (typeof v === 'number' ? v : d);
  return {
    bufferAfterMin: num(st.bufferAfterMin, 0),
    minLeadTimeMin: num(st.minLeadTimeMin, 30),
    maxAdvanceDays: num(st.maxAdvanceDays, 30),
    autoConfirmOnline: typeof st.autoConfirmOnline === 'boolean' ? st.autoConfirmOnline : true,
    approvalTimeoutMin: num(st.approvalTimeoutMin, 60),
    cancellationWindowMin: num(st.cancellationWindowMin, 120),
    gstRateBps: num(st.gstRateBps, 0),
  };
}

function toOpeningHours(s: SalonLike): OpeningHoursDay[] {
  return (s.openingHours ?? [])
    .map((d) => ({ day: d.day ?? 0, open: d.open ?? '', close: d.close ?? '', closed: !!d.closed }))
    .sort((a, b) => a.day - b.day);
}

function toHolidays(s: SalonLike): Holiday[] {
  return (s.holidays ?? [])
    .filter((h): h is { date: string; reason?: string | null } => !!h.date)
    .map((h) => ({ date: h.date, reason: h.reason ?? null }))
    .sort((a, b) => a.date.localeCompare(b.date));
}

export function toSalonDetail(s: SalonLike, opts: { now: Date; near?: LatLng | null }): SalonDetail {
  const tz = s.timezone ?? DEFAULT_TIMEZONE;
  const settings = toSettings(s);
  const { openNow, todayHours } = openStatus(s, tz, opts.now);
  return {
    ...toSalonCard(s, opts),
    description: s.description ?? null,
    phone: s.phone ?? '',
    address: {
      line1: s.address?.line1 ?? '',
      area: s.address?.area ?? '',
      city: s.address?.city ?? '',
      state: s.address?.state ?? '',
      pincode: s.address?.pincode ?? '',
    },
    location: salonLatLng(s),
    openingHours: toOpeningHours(s),
    holidays: toHolidays(s),
    timezone: tz,
    openNow,
    todayHours,
    cancellationWindowMin: settings.cancellationWindowMin,
    autoConfirmOnline: settings.autoConfirmOnline,
    maxAdvanceDays: settings.maxAdvanceDays,
    photos: [...(s.photos ?? [])],
  };
}

export type PublishChecklist = OwnerSalonDTO['publishChecklist'];

export function toOwnerSalonDTO(s: SalonLike, checklist: PublishChecklist, now: Date): OwnerSalonDTO {
  return {
    ...toSalonDetail(s, { now }),
    status: (s.status ?? 'draft') as SalonStatus,
    settings: toSettings(s),
    ownerId: String(s.ownerId ?? ''),
    publishChecklist: checklist,
  };
}

export function toReviewDTO(r: { _id: Types.ObjectId | string; rating: number; text?: string | null; authorName: string; createdAt: Date }): ReviewDTO {
  return { id: String(r._id), rating: r.rating, text: r.text ?? null, authorName: r.authorName, createdAt: r.createdAt.toISOString() };
}
