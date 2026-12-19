import { DEFAULT_TIMEZONE, type OwnerSalonDTO, type ServiceDTO, type StaffDTO } from '@salonos/shared';
import { useQueryClient, type QueryClient } from '@tanstack/react-query';
import { useCallback, useSyncExternalStore } from 'react';
import { useBizAuth } from '@/auth';
import { ApiError } from '@/lib/api';
import { useApiQuery } from '@/lib/useApi';
import { isOwnerRole } from './logic';

/** Query keys for the day screens. All start with ['biz-ops', salonId]. */
export const bizKeys = {
  all: (sid: string) => ['biz-ops', sid] as const,
  salon: (sid: string) => ['biz-ops', sid, 'salon'] as const,
  services: (sid: string) => ['biz-ops', sid, 'services'] as const,
  staff: (sid: string) => ['biz-ops', sid, 'staff'] as const,
  dashboard: (sid: string, date: string | null) => ['biz-ops', sid, 'dashboard', date ?? 'today'] as const,
  calendar: (sid: string, date: string) => ['biz-ops', sid, 'calendar', date] as const,
  appointments: (sid: string, filters: Record<string, string | undefined>) => ['biz-ops', sid, 'appointments', filters] as const,
  appointment: (sid: string, id: string) => ['biz-ops', sid, 'appointment', id] as const,
  walkinOptions: (sid: string, serviceIds: string[]) => ['biz-ops', sid, 'walkin-options', [...serviceIds].sort().join(',')] as const,
  customers: (sid: string, q: string) => ['biz-ops', sid, 'customers', q] as const,
  customer: (sid: string, id: string) => ['biz-ops', sid, 'customer', id] as const,
};

/** Data that changes when a booking changes. */
const BOOKING_PARTS = new Set(['dashboard', 'calendar', 'appointments', 'appointment', 'walkin-options', 'customers', 'customer']);

/** Refetch everything a booking change can affect (dashboard, calendar, lists, details, walk-in cards). */
export function invalidateBookings(qc: QueryClient, salonId: string): Promise<void> {
  return qc.invalidateQueries({
    predicate: (q) => q.queryKey[0] === 'biz-ops' && q.queryKey[1] === salonId && BOOKING_PARTS.has(String(q.queryKey[2])),
  });
}

export function useInvalidateBookings(salonId: string) {
  const qc = useQueryClient();
  return useCallback(() => invalidateBookings(qc, salonId), [qc, salonId]);
}

/** The logged-in owner/staff, their salon and what they are allowed to do. */
export function useBizContext() {
  const { user } = useBizAuth();
  const role = user?.role ?? 'staff';
  return {
    user,
    salonId: user?.salonId ?? '',
    role,
    staffId: user?.staffId ?? null,
    isOwner: isOwnerRole(role),
  };
}

/** The salon (timezone, settings). Staff may read it too. */
export function useSalon(salonId: string) {
  return useApiQuery<OwnerSalonDTO>(bizKeys.salon(salonId), `/biz/salons/${salonId}`, {
    enabled: Boolean(salonId),
    staleTime: 5 * 60_000,
  });
}

/** Salon timezone; IST until the salon has loaded (every salon in the MVP is in India). */
export function useSalonTimezone(salonId: string): string {
  return useSalon(salonId).data?.timezone ?? DEFAULT_TIMEZONE;
}

export function useServices(salonId: string) {
  return useApiQuery<ServiceDTO[]>(bizKeys.services(salonId), `/biz/salons/${salonId}/services`, {
    enabled: Boolean(salonId),
    staleTime: 60_000,
  });
}

export function useStaffList(salonId: string, enabled = true) {
  return useApiQuery<StaffDTO[]>(bizKeys.staff(salonId), `/biz/salons/${salonId}/staff`, {
    enabled: Boolean(salonId) && enabled,
    staleTime: 60_000,
  });
}

/** 409 from the API: someone else took the time first, or the booking changed meanwhile. */
export function isConflict(error: unknown): boolean {
  return error instanceof ApiError && (error.code === 'SLOT_TAKEN' || error.code === 'CONFLICT' || error.status === 409);
}

// ------------------------------------------------------------------ screen width

const WIDE_QUERY = '(min-width: 48rem)';

function subscribeWide(cb: () => void) {
  if (typeof window === 'undefined' || !window.matchMedia) return () => {};
  const mq = window.matchMedia(WIDE_QUERY);
  mq.addEventListener('change', cb);
  return () => mq.removeEventListener('change', cb);
}

function getWide() {
  return typeof window !== 'undefined' && !!window.matchMedia && window.matchMedia(WIDE_QUERY).matches;
}

/** True on tablets/laptops (>= 768 px), where the shell shows the sidebar. */
export function useIsWide(): boolean {
  return useSyncExternalStore(subscribeWide, getWide, () => false);
}
