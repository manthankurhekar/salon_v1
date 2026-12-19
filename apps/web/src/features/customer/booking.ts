import { addMinutes, formatTime12, SLOT_MINUTES, type ServiceDTO, type SlotDTO, type StylistPublicDTO } from '@salonos/shared';

/** "any" or a stylist id. */
export type StylistChoice = 'any' | (string & {});

/** Stylists who can do EVERY chosen service (a booking has one stylist for all its services). */
export function stylistsForServices<T extends Pick<StylistPublicDTO, 'serviceIds'>>(
  stylists: readonly T[],
  serviceIds: readonly string[],
): T[] {
  if (serviceIds.length === 0) return [...stylists];
  return stylists.filter((s) => serviceIds.every((id) => s.serviceIds.includes(id)));
}

export interface ServiceSummary {
  services: ServiceDTO[];
  totalDurationMin: number;
  subtotalPaise: number;
  /** "Haircut + Beard trim" */
  title: string;
}

/** The chosen services in menu order, with their total time and price. Unknown ids are ignored. */
export function summarizeServices(all: readonly ServiceDTO[], selectedIds: readonly string[]): ServiceSummary {
  const wanted = new Set(selectedIds);
  const services = all.filter((s) => wanted.has(s.id));
  return {
    services,
    totalDurationMin: services.reduce((sum, s) => sum + s.durationMin, 0),
    subtotalPaise: services.reduce((sum, s) => sum + s.pricePaise, 0),
    title: services.map((s) => s.name).join(' + '),
  };
}

/** 65 → "65 min"; 120 → "120 min". Bookings are short, so minutes read best (same as the designs). */
export function formatDuration(min: number): string {
  return `${min} min`;
}

/** Real end time the customer sees (not rounded up to 15-minute blocks). */
export function bookingEnd(startAt: string | Date, totalDurationMin: number): Date {
  return addMinutes(typeof startAt === 'string' ? new Date(startAt) : startAt, totalDurationMin);
}

/** "11:45 AM – 12:50 PM" in the salon's timezone. */
export function formatTimeRange(startAt: string | Date, totalDurationMin: number, tz: string): string {
  const start = typeof startAt === 'string' ? new Date(startAt) : startAt;
  return `${formatTime12(start, tz)} – ${formatTime12(bookingEnd(start, totalDurationMin), tz)}`;
}

/** "a,b,,c" → ["a","b","c"] (keeps order, drops duplicates and blanks). */
export function parseIdList(value: string | null | undefined): string[] {
  if (!value) return [];
  return [...new Set(value.split(',').map((s) => s.trim()).filter(Boolean))];
}

/** URL for the booking flow with services and stylist already chosen. */
export function bookUrl(slug: string, opts: { serviceIds?: readonly string[]; stylistId?: string | null } = {}): string {
  const params = new URLSearchParams();
  if (opts.serviceIds && opts.serviceIds.length > 0) params.set('services', opts.serviceIds.join(','));
  if (opts.stylistId) params.set('stylist', opts.stylistId);
  const qs = params.toString();
  return `/book/${encodeURIComponent(slug)}${qs ? `?${qs}` : ''}`;
}

/**
 * Reschedule helper. The public time grid counts the booking's OWN blocks as busy, so moving
 * 12:00 → 12:15 with the same stylist would look taken. This marks a start time free for that stylist
 * when every block it needs is either the booking's own block or a block we know is free
 * (covered by another start the server says is free for that stylist). The server still checks on save.
 */
export function withOwnBooking(
  slots: readonly SlotDTO[],
  own: { stylistId: string; startAt: string; blockEndAt: string },
  blocksNeeded: number,
): SlotDTO[] {
  const step = SLOT_MINUTES * 60_000;
  const ownStart = new Date(own.startAt).getTime();
  const ownEnd = new Date(own.blockEndAt).getTime();
  const free = new Set<number>();
  for (const s of slots) {
    if (!s.stylistIds.includes(own.stylistId)) continue;
    const t = new Date(s.startAt).getTime();
    for (let k = 0; k < blocksNeeded; k++) free.add(t + k * step);
  }
  for (let t = ownStart; t < ownEnd; t += step) free.add(t);

  return slots.map((s) => {
    if (s.stylistIds.includes(own.stylistId)) return s;
    const t = new Date(s.startAt).getTime();
    let fits = true;
    for (let k = 0; k < blocksNeeded; k++) {
      if (!free.has(t + k * step)) {
        fits = false;
        break;
      }
    }
    if (!fits) return s;
    return { ...s, available: true, stylistIds: [...s.stylistIds, own.stylistId] };
  });
}

/**
 * One Idempotency-Key per confirm attempt.
 * - Same booking details after a network error / 5xx (we don't know if it was saved) → same key,
 *   so the server returns the booking it may already have made instead of a false "slot taken".
 * - A clear answer (success, 4xx) or different details → a new key next time.
 */
export class IdempotencyKeeper {
  private key: string | null = null;
  private signature: string | null = null;

  constructor(private readonly makeKey: () => string = () => crypto.randomUUID()) {}

  keyFor(details: unknown): string {
    const sig = JSON.stringify(details);
    if (!this.key || this.signature !== sig) {
      this.key = this.makeKey();
      this.signature = sig;
    }
    return this.key;
  }

  /** Call after the server gave a clear answer, so the next attempt is a new booking. */
  reset(): void {
    this.key = null;
    this.signature = null;
  }
}

/** True when a failed request may still have reached the server (keep the same key for a retry). */
export function isUnclearFailure(status: number): boolean {
  return status === 0 || status >= 500;
}
