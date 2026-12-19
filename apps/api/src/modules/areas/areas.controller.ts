import * as lookup from './areas.service';

export const areas = () => lookup.listAreas();

export const promotions = () => lookup.activePromotions();
