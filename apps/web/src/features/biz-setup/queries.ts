import type { AreaDTO, AuthUser, OwnerSalonDTO, SalonPlanDTO, ServiceDTO, StaffDTO } from '@salonos/shared';
import { useQueryClient } from '@tanstack/react-query';
import { useBizAuth } from '@/auth';
import { useApiQuery } from '@/lib/useApi';

/** Query keys for the owner setup screens. All start with 'biz-setup' so one call can refresh them all. */
export const setupKeys = {
  all: ['biz-setup'] as const,
  salon: (salonId: string) => ['biz-setup', 'salon', salonId] as const,
  services: (salonId: string) => ['biz-setup', 'services', salonId] as const,
  staff: (salonId: string) => ['biz-setup', 'staff', salonId] as const,
  staffMember: (salonId: string, id: string) => ['biz-setup', 'staff', salonId, id] as const,
  plan: (salonId: string) => ['biz-setup', 'plan', salonId] as const,
  invoices: (salonId: string) => ['biz-setup', 'invoices', salonId] as const,
  invoice: (salonId: string, id: string) => ['biz-setup', 'invoices', salonId, id] as const,
  areas: ['areas'] as const,
};

/** The signed-in owner/staff and their salon id (null for an owner who has not made a salon yet). */
export function useBizUser(): { user: AuthUser | null; salonId: string | null; isOwner: boolean } {
  const { user } = useBizAuth();
  return { user, salonId: user?.salonId ?? null, isOwner: user?.role === 'owner' };
}

export function useOwnerSalon(salonId: string | null) {
  return useApiQuery<OwnerSalonDTO>(setupKeys.salon(salonId ?? 'none'), `/biz/salons/${salonId}`, { enabled: !!salonId });
}

export function useSalonServices(salonId: string | null) {
  return useApiQuery<ServiceDTO[]>(setupKeys.services(salonId ?? 'none'), `/biz/salons/${salonId}/services`, { enabled: !!salonId });
}

export function useSalonStaff(salonId: string | null) {
  return useApiQuery<StaffDTO[]>(setupKeys.staff(salonId ?? 'none'), `/biz/salons/${salonId}/staff`, { enabled: !!salonId });
}

export function useStaffMember(salonId: string | null, id: string | undefined) {
  return useApiQuery<StaffDTO>(setupKeys.staffMember(salonId ?? 'none', id ?? 'none'), `/biz/salons/${salonId}/staff/${id}`, {
    enabled: !!salonId && !!id,
  });
}

export function useSalonPlan(salonId: string | null, enabled = true) {
  return useApiQuery<SalonPlanDTO>(setupKeys.plan(salonId ?? 'none'), `/biz/salons/${salonId}/plan`, { enabled: enabled && !!salonId });
}

/** City areas rarely change, so they are kept for 10 minutes. */
export function useAreas() {
  return useApiQuery<AreaDTO[]>(setupKeys.areas, '/areas', { staleTime: 10 * 60_000 });
}

/** Put a fresh salon answer in the cache (after PATCH/PUT/POST that return the salon). */
export function useSetSalonCache() {
  const qc = useQueryClient();
  return (salon: OwnerSalonDTO) => qc.setQueryData(setupKeys.salon(salon.id), salon);
}

/**
 * After a change to services or staff, refresh our lists and also any other screen's cached data
 * (Today, Calendar, Walk-ins use their own keys), so nobody sees an old service or stylist.
 */
export function useRefreshSalonData() {
  const qc = useQueryClient();
  return (salonId: string) => {
    void qc.invalidateQueries({ queryKey: setupKeys.salon(salonId) });
    void qc.invalidateQueries({
      predicate: (q) => {
        const key = q.queryKey;
        if (key[0] === 'biz-setup') return key[1] === 'services' || key[1] === 'staff';
        // Other screens' keys: refresh anything that mentions this salon.
        return key.some((part) => part === salonId);
      },
    });
  };
}
