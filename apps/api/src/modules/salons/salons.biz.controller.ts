import type { createSalonBody, holidayBody, holidayParams, salonHoursBody, salonParams, updateSalonBody } from '@salonos/shared';
import type { Ctx } from '../../lib/http';
import * as salons from './salons.service';

export const create = ({ auth, body }: Ctx<{ body: typeof createSalonBody }>) => salons.createSalon(auth!.userId, body);

export const get = ({ salon }: Ctx<{ params: typeof salonParams }>) => salons.getOwnerSalon(salon!.salonId);

export const update = ({ salon, body }: Ctx<{ params: typeof salonParams; body: typeof updateSalonBody }>) =>
  salons.updateSalon(salon!.salonId, body);

export const setHours = ({ salon, body }: Ctx<{ params: typeof salonParams; body: typeof salonHoursBody }>) =>
  salons.setOpeningHours(salon!.salonId, body);

export const addHoliday = ({ salon, body }: Ctx<{ params: typeof salonParams; body: typeof holidayBody }>) =>
  salons.addHoliday(salon!.salonId, body);

export const removeHoliday = ({ salon, params }: Ctx<{ params: typeof holidayParams }>) => salons.removeHoliday(salon!.salonId, params.date);

export const publish = ({ salon }: Ctx<{ params: typeof salonParams }>) => salons.publishSalon(salon!.salonId);
