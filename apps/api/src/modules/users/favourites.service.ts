import type { SalonCard } from '@salonos/shared';
import { clock } from '../../lib/clock';
import { Errors } from '../../lib/errors';
import { oid } from '../../lib/ids';
import { toSalonCard, type SalonLike } from '../salons/salon.mapper';
import { Salon } from '../salons/salon.model';
import { User } from './user.model';

/** Saved salons that are still live, newest first. */
export async function listFavourites(userId: string): Promise<SalonCard[]> {
  const user = await User.findById(userId).select('favouriteSalonIds').lean();
  if (!user) throw Errors.unauthenticated();
  const ids = [...(user.favouriteSalonIds ?? [])].reverse();
  if (!ids.length) return [];
  const salons = (await Salon.find({ _id: { $in: ids }, status: 'active' }).lean()) as SalonLike[];
  const byId = new Map(salons.map((s) => [String(s._id), s]));
  const now = clock.now();
  return ids.flatMap((id) => {
    const s = byId.get(String(id));
    return s ? [toSalonCard(s, { now })] : [];
  });
}

export async function addFavourite(userId: string, salonId: string): Promise<void> {
  if (!(await Salon.exists({ _id: oid(salonId), status: 'active' }))) throw Errors.notFound('Salon');
  await User.updateOne({ _id: oid(userId) }, { $addToSet: { favouriteSalonIds: oid(salonId) } });
}

export async function removeFavourite(userId: string, salonId: string): Promise<void> {
  await User.updateOne({ _id: oid(userId) }, { $pull: { favouriteSalonIds: oid(salonId) } });
}
