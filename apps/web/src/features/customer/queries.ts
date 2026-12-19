import type {
  AppointmentDTO,
  AreaDTO,
  AvailabilityDateDTO,
  AvailabilityDTO,
  MeResponse,
  PromotionDTO,
  ReviewDTO,
  SalonCard,
  SalonDetail,
  ServiceDTO,
  StylistPublicDTO,
} from '@salonos/shared';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useCustomerAuth } from '@/auth';
import { api, type ApiError } from '@/lib/api';
import { useApiQuery } from '@/lib/useApi';
import type { CustomerLocation } from './location';

/**
 * Query keys for the customer screens. Everything starts with "customer" so it never clashes with
 * the owner screens (both use the same QueryClient).
 */
export const customerKeys = {
  all: ['customer'] as const,
  areas: () => ['customer', 'areas'] as const,
  promotions: () => ['customer', 'promotions'] as const,
  popular: (lat: number, lng: number) => ['customer', 'popular', lat, lng] as const,
  recommended: (lat: number, lng: number, userId: string | null) => ['customer', 'recommended', lat, lng, userId] as const,
  search: (params: Record<string, unknown>) => ['customer', 'search', params] as const,
  salon: (slug: string, lat?: number, lng?: number) => ['customer', 'salon', slug, lat ?? null, lng ?? null] as const,
  services: (slug: string) => ['customer', 'salon', slug, 'services'] as const,
  staff: (slug: string) => ['customer', 'salon', slug, 'staff'] as const,
  reviews: (slug: string) => ['customer', 'salon', slug, 'reviews'] as const,
  /** prefix for every availability query of a salon (dates + grid), used to refetch after a 409 */
  availabilityAll: (slug: string) => ['customer', 'availability', slug] as const,
  availabilityDates: (slug: string, serviceIds: readonly string[], stylistId: string, from: string, days: number, exclude = '') =>
    ['customer', 'availability', slug, 'dates', serviceIds.join(','), stylistId, from, days, exclude] as const,
  availability: (slug: string, date: string, serviceIds: readonly string[], stylistId: string, exclude = '') =>
    ['customer', 'availability', slug, 'day', date, serviceIds.join(','), stylistId, exclude] as const,
  me: () => ['customer', 'me'] as const,
  favourites: () => ['customer', 'favourites'] as const,
  bookingsAll: () => ['customer', 'bookings'] as const,
  bookings: (scope: 'upcoming' | 'past') => ['customer', 'bookings', scope] as const,
  booking: (id: string) => ['customer', 'booking', id] as const,
};

export function useAreas() {
  return useApiQuery<AreaDTO[]>(customerKeys.areas(), '/areas', { staleTime: 60 * 60_000 });
}

export function usePromotions() {
  return useApiQuery<PromotionDTO[]>(customerKeys.promotions(), '/promotions/active', { staleTime: 5 * 60_000 });
}

export function usePopular(loc: CustomerLocation) {
  return useApiQuery<SalonCard[]>(customerKeys.popular(loc.lat, loc.lng), '/salons/popular', {
    query: { lat: loc.lat, lng: loc.lng },
  });
}

export function useRecommended(loc: CustomerLocation) {
  const { user, status } = useCustomerAuth();
  return useApiQuery<SalonCard[]>(customerKeys.recommended(loc.lat, loc.lng, user?.id ?? null), '/salons/recommended', {
    query: { lat: loc.lat, lng: loc.lng },
    // wait until we know who is asking, so a logged-in customer gets their own list straight away
    enabled: status !== 'loading',
  });
}

export function useSalon(slug: string, loc?: CustomerLocation, enabled = true) {
  return useApiQuery<SalonDetail>(customerKeys.salon(slug, loc?.lat, loc?.lng), `/salons/${encodeURIComponent(slug)}`, {
    query: loc ? { lat: loc.lat, lng: loc.lng } : undefined,
    enabled: enabled && Boolean(slug),
  });
}

export function useSalonServices(slug: string) {
  return useApiQuery<ServiceDTO[]>(customerKeys.services(slug), `/salons/${encodeURIComponent(slug)}/services`, {
    enabled: Boolean(slug),
  });
}

export function useSalonStaff(slug: string) {
  return useApiQuery<StylistPublicDTO[]>(customerKeys.staff(slug), `/salons/${encodeURIComponent(slug)}/staff`, {
    enabled: Boolean(slug),
  });
}

export function useSalonReviews(slug: string, enabled = true) {
  return useApiQuery<ReviewDTO[]>(customerKeys.reviews(slug), `/salons/${encodeURIComponent(slug)}/reviews`, { enabled: enabled && Boolean(slug) });
}

/** Which days have free time. Always fresh (staleTime 0). */
export function useAvailabilityDates(
  slug: string,
  serviceIds: readonly string[],
  stylistId: string,
  from: string,
  days: number,
  enabled = true,
  /** rescheduling: the customer's own booking, whose time the server counts as free */
  excludeAppointmentId?: string,
) {
  return useApiQuery<AvailabilityDateDTO[]>(
    customerKeys.availabilityDates(slug, serviceIds, stylistId, from, days, excludeAppointmentId),
    `/salons/${encodeURIComponent(slug)}/availability/dates`,
    {
      query: { from, days, serviceIds: [...serviceIds], stylistId, excludeAppointmentId },
      enabled: enabled && serviceIds.length > 0,
      staleTime: 0,
    },
  );
}

/** Time grid for one day. Always fresh (staleTime 0): nobody should see old free times. */
export function useAvailability(
  slug: string,
  date: string | null,
  serviceIds: readonly string[],
  stylistId: string,
  enabled = true,
  excludeAppointmentId?: string,
) {
  return useApiQuery<AvailabilityDTO>(
    customerKeys.availability(slug, date ?? '', serviceIds, stylistId, excludeAppointmentId),
    `/salons/${encodeURIComponent(slug)}/availability`,
    {
      query: { date, serviceIds: [...serviceIds], stylistId, excludeAppointmentId },
      enabled: enabled && Boolean(date) && serviceIds.length > 0,
      staleTime: 0,
    },
  );
}

/** Customer profile incl. favourite salon ids. Only runs when logged in. */
export function useMe() {
  const { status } = useCustomerAuth();
  return useApiQuery<MeResponse>(customerKeys.me(), '/me', { enabled: status === 'authed', realm: 'customer' });
}

export function useFavourites() {
  return useApiQuery<SalonCard[]>(customerKeys.favourites(), '/me/favourites', { realm: 'customer' });
}

export function useMyBookings(scope: 'upcoming' | 'past') {
  return useApiQuery<AppointmentDTO[]>(customerKeys.bookings(scope), '/me/bookings', {
    query: { scope },
    realm: 'customer',
    staleTime: 0,
  });
}

export function useMyBooking(id: string, enabled = true) {
  return useApiQuery<AppointmentDTO>(customerKeys.booking(id), `/me/bookings/${encodeURIComponent(id)}`, {
    realm: 'customer',
    enabled,
  });
}

/** Save / unsave a salon. Updates the cached favourite ids right away, and rolls back on failure. */
export function useToggleFavourite() {
  const qc = useQueryClient();
  return useMutation<void, ApiError, { salonId: string; save: boolean }, { prev: MeResponse | undefined }>({
    mutationFn: ({ salonId, save }) =>
      api<void>(`/me/favourites/${encodeURIComponent(salonId)}`, { method: save ? 'PUT' : 'DELETE', realm: 'customer' }),
    onMutate: async ({ salonId, save }) => {
      await qc.cancelQueries({ queryKey: customerKeys.me() });
      const prev = qc.getQueryData<MeResponse>(customerKeys.me());
      if (prev) {
        const ids = prev.favouriteSalonIds.filter((id) => id !== salonId);
        qc.setQueryData<MeResponse>(customerKeys.me(), { ...prev, favouriteSalonIds: save ? [...ids, salonId] : ids });
      }
      return { prev };
    },
    onError: (_err, _vars, ctx) => {
      if (ctx?.prev) qc.setQueryData(customerKeys.me(), ctx.prev);
    },
    onSettled: () => {
      void qc.invalidateQueries({ queryKey: customerKeys.me() });
      void qc.invalidateQueries({ queryKey: customerKeys.favourites() });
    },
  });
}
