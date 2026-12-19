import { SERVICE_CATEGORIES, type ServiceCategory } from '@salonos/shared';
import type { Types } from 'mongoose';
import { Service } from '../services/service.model';
import { Salon } from './salon.model';

/**
 * Lower-cased words of a text. Splits on anything that is not a letter, a combining mark or a digit,
 * so "Luxe & Co. Studio" → ["luxe", "co", "studio"]. Search uses the same split for the query.
 */
export function tokenize(text: string): string[] {
  return text
    .normalize('NFKC')
    .toLowerCase()
    .split(/[^\p{L}\p{M}\p{N}]+/u)
    .filter(Boolean);
}

/** Escapes a user string so it matches literally inside a RegExp. */
export function escapeRegex(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/** Search keywords = words of the salon name + service names + categories, lower-cased, no repeats. */
export function buildSearchKeywords(name: string, serviceNames: string[], categories: string[]): string[] {
  const words = new Set<string>();
  for (const text of [name, ...serviceNames, ...categories]) for (const w of tokenize(text)) words.add(w);
  return [...words];
}

/** Known categories only, in the app's fixed order (stable output for the UI). */
export function orderCategories(cats: Iterable<string>): ServiceCategory[] {
  const set = new Set(cats);
  return SERVICE_CATEGORIES.filter((c) => set.has(c));
}

/**
 * Recomputes the salon's stored copies after any service change:
 * - priceFromPaise = cheapest active service (null when none)
 * - categories     = categories of active services
 * - searchKeywords = salon name + active service names + those categories
 */
export async function refreshSalonDerived(salonId: string | Types.ObjectId): Promise<void> {
  const [salon, services] = await Promise.all([
    Salon.findById(salonId).select('name').lean(),
    Service.find({ salonId, active: true }).select('name category pricePaise').lean(),
  ]);
  if (!salon) return;
  const categories = orderCategories(services.map((s) => s.category));
  const priceFromPaise = services.length ? Math.min(...services.map((s) => s.pricePaise)) : null;
  const searchKeywords = buildSearchKeywords(
    salon.name,
    services.map((s) => s.name),
    categories,
  );
  await Salon.updateOne({ _id: salon._id }, { $set: { priceFromPaise, categories, searchKeywords } });
}
