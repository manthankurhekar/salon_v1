import type { createServiceBody, ServiceDTO, updateServiceBody } from '@salonos/shared';
import type { z } from 'zod';
import { Errors } from '../../lib/errors';
import { oid } from '../../lib/ids';
import type { SalonAccess } from '../../middleware/salonAccess';
import { assertWithinPlanLimit } from '../business/planLimits';
import { refreshSalonDerived } from '../salons/salon.derived';
import { toServiceDTO } from './service.mapper';
import { Service } from './service.model';

type CreateServiceInput = z.output<typeof createServiceBody>;
type UpdateServiceInput = z.output<typeof updateServiceBody>;

/** Owners (and admins) see hidden services too; staff only see active ones. */
export async function listServices(access: SalonAccess): Promise<ServiceDTO[]> {
  const filter: Record<string, unknown> = { salonId: oid(access.salonId) };
  if (access.role === 'staff') filter.active = true;
  const services = await Service.find(filter).sort({ sortOrder: 1, createdAt: 1 }).lean();
  return services.map(toServiceDTO);
}

export async function createService(salonId: string, input: CreateServiceInput): Promise<ServiceDTO> {
  await assertWithinPlanLimit(salonId, 'maxServices');
  let sortOrder = input.sortOrder;
  if (sortOrder === undefined) {
    const last = await Service.findOne({ salonId: oid(salonId) }).sort({ sortOrder: -1 }).select('sortOrder').lean();
    sortOrder = (last?.sortOrder ?? 0) + 1;
  }
  const created = await Service.create({
    salonId: oid(salonId),
    name: input.name,
    category: input.category,
    durationMin: input.durationMin,
    pricePaise: input.pricePaise,
    gender: input.gender,
    description: input.description ?? null,
    sortOrder,
    active: true,
  });
  await refreshSalonDerived(salonId);
  return toServiceDTO(created.toObject());
}

/** Partial update. Turning a hidden service back on counts against the plan limit. */
export async function updateService(salonId: string, id: string, input: UpdateServiceInput): Promise<ServiceDTO> {
  const current = await Service.findOne({ _id: oid(id), salonId: oid(salonId) }).lean();
  if (!current) throw Errors.notFound('Service');
  if (input.active === true && current.active === false) await assertWithinPlanLimit(salonId, 'maxServices');
  const set: Record<string, unknown> = {};
  for (const key of ['name', 'category', 'durationMin', 'pricePaise', 'gender', 'description', 'sortOrder', 'active'] as const) {
    if (input[key] !== undefined) set[key] = input[key];
  }
  const updated = Object.keys(set).length
    ? await Service.findOneAndUpdate({ _id: current._id }, { $set: set }, { returnDocument: 'after' }).lean()
    : current;
  if (!updated) throw Errors.notFound('Service');
  await refreshSalonDerived(salonId);
  return toServiceDTO(updated);
}

/** "Delete" only hides the service, so old bookings still point to it. */
export async function hideService(salonId: string, id: string): Promise<void> {
  const res = await Service.updateOne({ _id: oid(id), salonId: oid(salonId) }, { $set: { active: false } });
  if (res.matchedCount === 0) throw Errors.notFound('Service');
  await refreshSalonDerived(salonId);
}
