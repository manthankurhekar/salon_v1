import type { createServiceBody, salonItemParams, salonParams, updateServiceBody } from '@salonos/shared';
import type { Ctx } from '../../lib/http';
import * as services from './services.service';

export const list = ({ salon }: Ctx<{ params: typeof salonParams }>) => services.listServices(salon!);

export const create = ({ salon, body }: Ctx<{ params: typeof salonParams; body: typeof createServiceBody }>) =>
  services.createService(salon!.salonId, body);

export const update = ({ salon, params, body, req }: Ctx<{ params: typeof salonItemParams; body: typeof updateServiceBody }>) => {
  // The shared schema gives `gender` a default even in the partial PATCH schema; only change it when it was sent.
  const sentGender = typeof req.body === 'object' && req.body !== null && Object.hasOwn(req.body, 'gender');
  return services.updateService(salon!.salonId, params.id, sentGender ? body : { ...body, gender: undefined });
};

export const remove = async ({ salon, params }: Ctx<{ params: typeof salonItemParams }>) => {
  await services.hideService(salon!.salonId, params.id);
};
