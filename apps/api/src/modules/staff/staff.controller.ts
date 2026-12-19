import type {
  createStaffBody,
  salonItemParams,
  salonParams,
  staffLoginBody,
  staffScheduleBody,
  timeOffBody,
  timeOffParams,
  updateStaffBody,
} from '@salonos/shared';
import type { Ctx } from '../../lib/http';
import * as staff from './staff.service';

export const list = ({ salon }: Ctx<{ params: typeof salonParams }>) => staff.listStaff(salon!);

export const get = ({ salon, params }: Ctx<{ params: typeof salonItemParams }>) => staff.getStaff(salon!, params.id);

export const create = ({ salon, auth, body }: Ctx<{ params: typeof salonParams; body: typeof createStaffBody }>) =>
  staff.createStaff(salon!, auth!, body);

export const update = ({ salon, params, body }: Ctx<{ params: typeof salonItemParams; body: typeof updateStaffBody }>) =>
  staff.updateStaff(salon!.salonId, params.id, body);

export const remove = async ({ salon, params }: Ctx<{ params: typeof salonItemParams }>) => {
  await staff.deactivateStaff(salon!.salonId, params.id);
};

export const schedule = ({ salon, params, body }: Ctx<{ params: typeof salonItemParams; body: typeof staffScheduleBody }>) =>
  staff.setSchedule(salon!.salonId, params.id, body);

export const addTimeOff = ({ salon, params, body }: Ctx<{ params: typeof salonItemParams; body: typeof timeOffBody }>) =>
  staff.addTimeOff(salon!.salonId, params.id, body);

export const removeTimeOff = ({ salon, params }: Ctx<{ params: typeof timeOffParams }>) =>
  staff.removeTimeOff(salon!.salonId, params.id, params.timeOffId);

export const createLogin = ({ salon, params, body }: Ctx<{ params: typeof salonItemParams; body: typeof staffLoginBody }>) =>
  staff.createStaffLogin(salon!.salonId, params.id, body);
