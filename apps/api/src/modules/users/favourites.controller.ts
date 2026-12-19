import type { salonParams } from '@salonos/shared';
import type { Ctx } from '../../lib/http';
import * as favourites from './favourites.service';

export const list = ({ auth }: Ctx<object>) => favourites.listFavourites(auth!.userId);

export const add = async ({ auth, params }: Ctx<{ params: typeof salonParams }>) => {
  await favourites.addFavourite(auth!.userId, params.salonId);
};

export const remove = async ({ auth, params }: Ctx<{ params: typeof salonParams }>) => {
  await favourites.removeFavourite(auth!.userId, params.salonId);
};
