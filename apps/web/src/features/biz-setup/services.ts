import { SERVICE_CATEGORIES, type ServiceDTO, type StaffDTO } from '@salonos/shared';

/** Services grouped by category (in the app's category order); in each group shown ones first, then hidden. */
export function groupServices(services: readonly ServiceDTO[]): Array<{ category: string; services: ServiceDTO[] }> {
  const order = new Map<string, number>(SERVICE_CATEGORIES.map((c, i) => [c, i]));
  const groups = new Map<string, ServiceDTO[]>();
  for (const s of services) groups.set(s.category, [...(groups.get(s.category) ?? []), s]);
  return [...groups.entries()]
    .sort(([a], [b]) => (order.get(a) ?? 99) - (order.get(b) ?? 99) || a.localeCompare(b))
    .map(([category, list]) => ({
      category,
      services: [...list].sort((a, b) => Number(b.active) - Number(a.active) || a.sortOrder - b.sortOrder || a.name.localeCompare(b.name)),
    }));
}

/** Ids of the active stylists who do this service. */
export function activeStaffDoing(staff: readonly StaffDTO[], serviceId: string): string[] {
  return staff.filter((s) => s.active && s.serviceIds.includes(serviceId)).map((s) => s.id);
}

/**
 * The stylist updates needed so that exactly the `selected` active stylists do this service.
 * Inactive stylists are left alone. Only stylists whose list really changes are returned.
 */
export function staffServiceUpdates(
  staff: readonly StaffDTO[],
  serviceId: string,
  selected: ReadonlySet<string>,
): Array<{ staffId: string; name: string; serviceIds: string[] }> {
  const out: Array<{ staffId: string; name: string; serviceIds: string[] }> = [];
  for (const s of staff) {
    if (!s.active) continue;
    const has = s.serviceIds.includes(serviceId);
    const want = selected.has(s.id);
    if (has === want) continue;
    out.push({
      staffId: s.id,
      name: s.name,
      serviceIds: want ? [...s.serviceIds, serviceId] : s.serviceIds.filter((id) => id !== serviceId),
    });
  }
  return out;
}
