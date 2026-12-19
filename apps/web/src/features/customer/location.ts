import type { AreaDTO } from '@salonos/shared';
import { useCallback, useSyncExternalStore } from 'react';

/** The customer's chosen place. Saved in localStorage so the home screen remembers it. */
export interface CustomerLocation {
  areaId: string | null;
  name: string;
  city: string;
  lat: number;
  lng: number;
  /** gps = browser location, picked = chosen from the list, default = nothing chosen yet */
  source: 'gps' | 'picked' | 'default';
}

export const LOCATION_STORAGE_KEY = 'salonos.customer.location';

/** Used when the customer has not chosen anything yet. */
export const DEFAULT_LOCATION: CustomerLocation = {
  areaId: null,
  name: 'Bandra West',
  city: 'Mumbai',
  lat: 19.0596,
  lng: 72.8295,
  source: 'default',
};

function isLocation(v: unknown): v is CustomerLocation {
  if (!v || typeof v !== 'object') return false;
  const o = v as Record<string, unknown>;
  return (
    typeof o.name === 'string' &&
    typeof o.city === 'string' &&
    typeof o.lat === 'number' &&
    typeof o.lng === 'number' &&
    Number.isFinite(o.lat) &&
    Number.isFinite(o.lng)
  );
}

export function readSavedLocation(): CustomerLocation | null {
  try {
    const raw = window.localStorage.getItem(LOCATION_STORAGE_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    return isLocation(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

const listeners = new Set<() => void>();
let cached: CustomerLocation | null | undefined;

function snapshot(): CustomerLocation {
  if (cached === undefined) cached = readSavedLocation();
  return cached ?? DEFAULT_LOCATION;
}

export function saveLocation(loc: CustomerLocation): void {
  cached = loc;
  try {
    window.localStorage.setItem(LOCATION_STORAGE_KEY, JSON.stringify(loc));
  } catch {
    // Private mode or full storage: the choice still works until the page reloads.
  }
  for (const l of listeners) l();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  const onStorage = (e: StorageEvent) => {
    if (e.key === LOCATION_STORAGE_KEY) {
      cached = undefined;
      listener();
    }
  };
  window.addEventListener('storage', onStorage);
  return () => {
    listeners.delete(listener);
    window.removeEventListener('storage', onStorage);
  };
}

/** Current location (saved choice, else Bandra West) and a setter that remembers it. */
export function useCustomerLocation(): [CustomerLocation, (loc: CustomerLocation) => void] {
  const loc = useSyncExternalStore(subscribe, snapshot, () => DEFAULT_LOCATION);
  const set = useCallback((next: CustomerLocation) => saveLocation(next), []);
  return [loc, set];
}

/** Straight-line distance in km (haversine). */
export function distanceKm(aLat: number, aLng: number, bLat: number, bLng: number): number {
  const R = 6371;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(bLat - aLat);
  const dLng = toRad(bLng - aLng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toRad(aLat)) * Math.cos(toRad(bLat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

/** The area closest to a point, or null when the list is empty. */
export function nearestArea(areas: readonly AreaDTO[], lat: number, lng: number): AreaDTO | null {
  let best: AreaDTO | null = null;
  let bestKm = Infinity;
  for (const a of areas) {
    const km = distanceKm(lat, lng, a.lat, a.lng);
    if (km < bestKm) {
      best = a;
      bestKm = km;
    }
  }
  return best;
}

export function locationFromArea(area: AreaDTO, source: CustomerLocation['source']): CustomerLocation {
  return { areaId: area.id, name: area.name, city: area.city, lat: area.lat, lng: area.lng, source };
}

/** Ask the browser for the current position. Rejects with a plain message. */
export function getBrowserPosition(timeoutMs = 10_000): Promise<{ lat: number; lng: number }> {
  return new Promise((resolve, reject) => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      reject(new Error("This browser can't share your location. Please pick your area from the list."));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => resolve({ lat: pos.coords.latitude, lng: pos.coords.longitude }),
      (err) => {
        const msg =
          err.code === err.PERMISSION_DENIED
            ? 'Location is turned off for this site. Please pick your area from the list.'
            : "We couldn't find your location. Please pick your area from the list.";
        reject(new Error(msg));
      },
      { enableHighAccuracy: false, timeout: timeoutMs, maximumAge: 5 * 60_000 },
    );
  });
}
