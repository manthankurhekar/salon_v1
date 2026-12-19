import type { customersListQuery, salonItemParams, salonParams, updateCustomerBody } from '@salonos/shared';
import type { Ctx } from '../../lib/http';
import * as svc from './customers.service';

export const list = ({ salon, query }: Ctx<{ params: typeof salonParams; query: typeof customersListQuery }>) =>
  svc.listCustomers(salon!.salonId, query);

export const detail = ({ salon, params }: Ctx<{ params: typeof salonItemParams }>) => svc.getCustomer(salon!.salonId, params.id);

export const update = ({ salon, params, body }: Ctx<{ params: typeof salonItemParams; body: typeof updateCustomerBody }>) =>
  svc.updateCustomer(salon!.salonId, params.id, body);
