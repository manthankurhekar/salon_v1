import type { Page, ReviewDTO, SalonCard, SalonDetail, salonSearchQuery, ServiceDTO, StylistPublicDTO } from '@salonos/shared';
import type { PipelineStage, Types } from 'mongoose';
import type { z } from 'zod';
import { clock } from '../../lib/clock';
import { Errors } from '../../lib/errors';
import { oid } from '../../lib/ids';
import type { AuthContext } from '../../middleware/auth';
import { Appointment } from '../appointments/appointment.model';
import { Review } from '../reviews/review.model';
import { toServiceDTO } from '../services/service.mapper';
import { Service } from '../services/service.model';
import { toStylistPublicDTO } from '../staff/staff.mapper';
import { Staff } from '../staff/staff.model';
import { escapeRegex, tokenize } from './salon.derived';
import { toReviewDTO, toSalonCard, toSalonDetail, type LatLng, type SalonLike } from './salon.mapper';
import { Salon } from './salon.model';

type SearchInput = z.output<typeof salonSearchQuery>;

/** "Popular nearby" and "Recommended" look this far around the customer. */
export const NEARBY_KM = 10;
export const HOME_LIST_MAX = 10;

const CARD_FIELDS = {
  slug: 1,
  name: 1,
  address: 1,
  location: 1,
  ratingAvg: 1,
  ratingCount: 1,
  priceFromPaise: 1,
  photos: 1,
  categories: 1,
  listing: 1,
} as const;

const BY_RATING = { ratingAvg: -1, ratingCount: -1, _id: 1 } as const;

/** Both lat and lng, or neither. */
export function nearFrom(q: { lat?: number; lng?: number }): LatLng | null {
  const hasLat = q.lat !== undefined;
  const hasLng = q.lng !== undefined;
  if (hasLat !== hasLng) {
    throw Errors.validation([{ in: 'query', path: hasLat ? 'lng' : 'lat', message: 'Give both lat and lng' }], 'Give both lat and lng');
  }
  return hasLat && hasLng ? { lat: q.lat!, lng: q.lng! } : null;
}

/**
 * Filter for active salons. `q`: every word must be the start of some search keyword (anchored, escaped
 * prefix regex, so it can use the {status, searchKeywords} index). Works inside $geoNear.query too, where
 * $text is not allowed.
 */
export function discoveryFilter(opts: { category?: string; q?: string; extra?: Record<string, unknown> }): Record<string, unknown> {
  const filter: Record<string, unknown> = { status: 'active', ...(opts.extra ?? {}) };
  if (opts.category) filter.categories = opts.category;
  const words = opts.q ? tokenize(opts.q) : [];
  if (words.length) filter.$and = words.map((w) => ({ searchKeywords: { $regex: new RegExp(`^${escapeRegex(w)}`) } }));
  return filter;
}

function geoNearStage(near: LatLng, radiusKm: number, query: Record<string, unknown>): PipelineStage.GeoNear {
  return {
    $geoNear: {
      near: { type: 'Point', coordinates: [near.lng, near.lat] },
      key: 'location',
      distanceField: 'distanceMeters',
      maxDistance: radiusKm * 1000,
      spherical: true,
      query,
    },
  };
}

/** GET /salons — near-me search ($geoNear first) or, without a location, a plain rating-ordered find. */
export async function searchSalons(input: SearchInput): Promise<Page<SalonCard>> {
  const now = clock.now();
  const near = nearFrom(input);
  const filter = discoveryFilter({ category: input.category, q: input.q });
  let docs: SalonLike[];
  if (near) {
    const pipeline: PipelineStage[] = [geoNearStage(near, input.radiusKm, filter)];
    if (input.sort === 'rating') pipeline.push({ $sort: { ratingAvg: -1, ratingCount: -1, distanceMeters: 1, _id: 1 } });
    pipeline.push({ $skip: input.cursor }, { $limit: input.limit + 1 }, { $project: { ...CARD_FIELDS, distanceMeters: 1 } });
    docs = await Salon.aggregate<SalonLike>(pipeline);
  } else {
    docs = (await Salon.find(filter)
      .select(CARD_FIELDS)
      .sort(BY_RATING)
      .skip(input.cursor)
      .limit(input.limit + 1)
      .lean()) as SalonLike[];
  }
  const hasMore = docs.length > input.limit;
  return {
    items: docs.slice(0, input.limit).map((d) => toSalonCard(d, { now })),
    nextCursor: hasMore ? input.cursor + input.limit : null,
  };
}

/** Rating-ordered active salons; within NEARBY_KM when a location is given. */
async function topRatedDocs(near: LatLng | null, extra: Record<string, unknown>, limit: number): Promise<SalonLike[]> {
  const filter = discoveryFilter({ extra });
  if (near) {
    return Salon.aggregate<SalonLike>([
      geoNearStage(near, NEARBY_KM, filter),
      { $sort: { ratingAvg: -1, ratingCount: -1, distanceMeters: 1, _id: 1 } },
      { $limit: limit },
      { $project: { ...CARD_FIELDS, distanceMeters: 1 } },
    ]);
  }
  return (await Salon.find(filter).select(CARD_FIELDS).sort(BY_RATING).limit(limit).lean()) as SalonLike[];
}

/** Featured (listing.featuredUntil > now) first, then by rating; within NEARBY_KM when a location is given. */
async function popularDocs(near: LatLng | null, now: Date): Promise<SalonLike[]> {
  const filter = discoveryFilter({});
  const first: PipelineStage[] = near ? [geoNearStage(near, NEARBY_KM, filter)] : [{ $match: filter }];
  return Salon.aggregate<SalonLike>([
    ...first,
    { $addFields: { _featured: { $cond: [{ $gt: ['$listing.featuredUntil', now] }, 1, 0] } } },
    { $sort: { _featured: -1, ratingAvg: -1, ratingCount: -1, ...(near ? { distanceMeters: 1 } : {}), _id: 1 } },
    { $limit: HOME_LIST_MAX },
    { $project: { ...CARD_FIELDS, ...(near ? { distanceMeters: 1 } : {}) } },
  ]);
}

export async function popularSalons(q: { lat?: number; lng?: number }): Promise<SalonCard[]> {
  const now = clock.now();
  const near = nearFrom(q);
  return (await popularDocs(near, now)).map((d) => toSalonCard(d, { now, near }));
}

/**
 * "Recommended for you", first tier that gives any result:
 * 1. a customer with bookings: salons they haven't booked whose categories overlap the salons they booked;
 * 2. top-rated nearby salons that are not in the Popular list;
 * 3. top-rated active salons anywhere (so it is never empty while any active salon exists).
 */
export async function recommendedSalons(auth: AuthContext | null, q: { lat?: number; lng?: number }): Promise<SalonCard[]> {
  const now = clock.now();
  const near = nearFrom(q);
  const cards = (docs: SalonLike[]) => docs.map((d) => toSalonCard(d, { now, near }));

  if (auth?.role === 'customer') {
    const bookedIds = (await Appointment.distinct('salonId', { 'customer.userId': oid(auth.userId) })) as Types.ObjectId[];
    if (bookedIds.length) {
      const booked = await Salon.find({ _id: { $in: bookedIds } }).select('categories').lean();
      const categories = [...new Set(booked.flatMap((s) => s.categories ?? []))];
      if (categories.length) {
        const docs = await topRatedDocs(near, { categories: { $in: categories }, _id: { $nin: bookedIds } }, HOME_LIST_MAX);
        if (docs.length) return cards(docs);
      }
    }
  }

  const popularIds = (await popularDocs(near, now)).map((d) => d._id);
  const notPopular = await topRatedDocs(near, { _id: { $nin: popularIds } }, HOME_LIST_MAX);
  if (notPopular.length) return cards(notPopular);

  return cards(await topRatedDocs(null, {}, HOME_LIST_MAX));
}

async function activeSalonBySlug(slug: string): Promise<SalonLike> {
  const salon = await Salon.findOne({ slug, status: 'active' }).lean();
  if (!salon) throw Errors.notFound('Salon');
  return salon as SalonLike;
}

export async function salonDetail(slug: string, q: { lat?: number; lng?: number }): Promise<SalonDetail> {
  const near = nearFrom(q);
  return toSalonDetail(await activeSalonBySlug(slug), { now: clock.now(), near });
}

export async function salonServices(slug: string): Promise<ServiceDTO[]> {
  const salon = await activeSalonBySlug(slug);
  const services = await Service.find({ salonId: salon._id, active: true }).sort({ sortOrder: 1, createdAt: 1 }).lean();
  return services.map(toServiceDTO);
}

export async function salonStylists(slug: string): Promise<StylistPublicDTO[]> {
  const salon = await activeSalonBySlug(slug);
  const staff = await Staff.find({ salonId: salon._id, active: true }).sort({ displayOrder: 1, createdAt: 1 }).lean();
  return staff.map(toStylistPublicDTO);
}

export async function salonReviews(slug: string): Promise<ReviewDTO[]> {
  const salon = await activeSalonBySlug(slug);
  const reviews = await Review.find({ salonId: salon._id }).sort({ createdAt: -1, _id: -1 }).limit(50).lean();
  return reviews.map(toReviewDTO);
}
