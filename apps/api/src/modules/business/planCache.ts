import type { PlanDoc } from './business.models';

/** In-memory cache of each salon's plan (used by requireFeature). Kept in its own file so there is no import cycle. */
export const PLAN_CACHE_TTL_MS = 60_000;
const MAX_ENTRIES = 10_000;
const cache = new Map<string, { plan: PlanDoc | null; expiresAt: number }>();

export function readCachedPlan(salonId: string, nowMs: number): { plan: PlanDoc | null } | undefined {
  const hit = cache.get(salonId);
  return hit && hit.expiresAt > nowMs ? { plan: hit.plan } : undefined;
}

export function writeCachedPlan(salonId: string, plan: PlanDoc | null, nowMs: number): void {
  if (cache.size >= MAX_ENTRIES) {
    for (const [k, v] of cache) if (v.expiresAt <= nowMs) cache.delete(k);
    if (cache.size >= MAX_ENTRIES) cache.clear();
  }
  cache.set(salonId, { plan, expiresAt: nowMs + PLAN_CACHE_TTL_MS });
}

/** Drop one salon's cached plan (after its subscription changes). */
export function invalidateSalonPlan(salonId: string): void {
  cache.delete(salonId);
}

/** Drop every cached plan (after a plan's features change). */
export function clearPlanCache(): void {
  cache.clear();
}
