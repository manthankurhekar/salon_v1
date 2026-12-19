import type { nearQuery, salonSearchQuery, slugParams } from '@salonos/shared';
import type { Ctx } from '../../lib/http';
import * as discovery from './discovery.service';

export const search = ({ query }: Ctx<{ query: typeof salonSearchQuery }>) => discovery.searchSalons(query);

export const popular = ({ query }: Ctx<{ query: typeof nearQuery }>) => discovery.popularSalons(query);

export const recommended = ({ query, auth }: Ctx<{ query: typeof nearQuery }>) => discovery.recommendedSalons(auth, query);

export const detail = ({ params, query }: Ctx<{ params: typeof slugParams; query: typeof nearQuery }>) =>
  discovery.salonDetail(params.slug, query);

export const services = ({ params }: Ctx<{ params: typeof slugParams }>) => discovery.salonServices(params.slug);

export const stylists = ({ params }: Ctx<{ params: typeof slugParams }>) => discovery.salonStylists(params.slug);

export const reviews = ({ params }: Ctx<{ params: typeof slugParams }>) => discovery.salonReviews(params.slug);
