import type { MeResponse } from '@salonos/shared';
import { Errors } from '../../lib/errors';
import { toAuthUser } from '../auth/session';
import { applyConsent } from './consent';
import { User, type UserDoc } from './user.model';

export async function getMe(userId: string): Promise<MeResponse> {
  const user = (await User.findById(userId).lean()) as UserDoc | null;
  if (!user) throw Errors.unauthenticated();
  return { ...toAuthUser(user), favouriteSalonIds: (user.favouriteSalonIds ?? []).map(String) };
}

export async function updateMe(
  userId: string,
  input: { name?: string; email?: string; consent?: { whatsapp: boolean; sms: boolean } },
): Promise<MeResponse> {
  const set: Record<string, unknown> = {};
  if (input.name !== undefined) set.name = input.name;
  if (input.email !== undefined) set.email = input.email;
  if (Object.keys(set).length) await User.updateOne({ _id: userId }, { $set: set });
  if (input.consent) await applyConsent(userId, input.consent, 'profile');
  return getMe(userId);
}
