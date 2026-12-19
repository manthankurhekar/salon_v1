import { DEFAULT_TIMEZONE, todayIn, type AreaDTO, type PromotionDTO } from '@salonos/shared';
import { clock } from '../../lib/clock';
import { Promotion } from '../business/business.models';
import { Area } from './area.model';
import { toAreaDTO, toPromotionDTO } from './areas.mapper';

export async function listAreas(): Promise<AreaDTO[]> {
  const areas = await Area.find().sort({ city: 1, sortOrder: 1, name: 1 }).lean();
  return areas.map(toAreaDTO);
}

/** Home banners valid today (IST dates, inclusive). */
export async function activePromotions(): Promise<PromotionDTO[]> {
  const today = todayIn(DEFAULT_TIMEZONE, clock.now());
  const promos = await Promotion.find({ active: true, placement: 'home_banner', validFrom: { $lte: today }, validTo: { $gte: today } })
    .sort({ validFrom: -1, createdAt: -1 })
    .lean();
  return promos.map(toPromotionDTO);
}
