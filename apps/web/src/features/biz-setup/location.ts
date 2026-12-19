import type { AreaDTO } from '@salonos/shared';

/** State for the cities we have areas in (the area list has no state field). Unknown city → ''. */
const STATE_OF_CITY: Record<string, string> = {
  mumbai: 'Maharashtra',
  pune: 'Maharashtra',
  'navi mumbai': 'Maharashtra',
  thane: 'Maharashtra',
  bengaluru: 'Karnataka',
  bangalore: 'Karnataka',
  delhi: 'Delhi',
  'new delhi': 'Delhi',
  gurugram: 'Haryana',
  gurgaon: 'Haryana',
  noida: 'Uttar Pradesh',
  hyderabad: 'Telangana',
  chennai: 'Tamil Nadu',
  kolkata: 'West Bengal',
  ahmedabad: 'Gujarat',
  jaipur: 'Rajasthan',
};

export function stateOfCity(city: string): string {
  return STATE_OF_CITY[city.trim().toLowerCase()] ?? '';
}

/** Straight-line distance in km (haversine). */
export function distanceKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }): number {
  const R = 6371;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** The closest area to a point, with its distance; null for an empty list. */
export function nearestArea(point: { lat: number; lng: number }, areas: readonly AreaDTO[]): { area: AreaDTO; km: number } | null {
  let best: { area: AreaDTO; km: number } | null = null;
  for (const area of areas) {
    const km = distanceKm(point, area);
    if (!best || km < best.km) best = { area, km };
  }
  return best;
}

/** Areas grouped by city, cities in first-seen order. */
export function groupAreasByCity(areas: readonly AreaDTO[]): Array<{ city: string; areas: AreaDTO[] }> {
  const map = new Map<string, AreaDTO[]>();
  for (const a of areas) map.set(a.city, [...(map.get(a.city) ?? []), a]);
  return [...map.entries()].map(([city, list]) => ({ city, areas: list }));
}
