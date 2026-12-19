import { clock } from '../../lib/clock';
import { ConsentLog } from '../auth/consentLog.model';
import { User } from './user.model';

/** Saves consent changes on the user and appends one ConsentLog row per channel that changed. */
export async function applyConsent(userId: string, consent: { whatsapp: boolean; sms: boolean }, source: string): Promise<void> {
  const user = await User.findById(userId).select('phone consent').lean();
  if (!user) return;
  const now = clock.now();
  const set: Record<string, unknown> = {};
  const logs: Array<Record<string, unknown>> = [];
  for (const channel of ['whatsapp', 'sms'] as const) {
    const before = !!user.consent?.[channel]?.granted;
    const after = consent[channel];
    if (before !== after) {
      set[`consent.${channel}`] = { granted: after, at: now, source };
      logs.push({ userId: user._id, phone: user.phone, channel, granted: after, source, at: now });
    }
  }
  if (logs.length) {
    await User.updateOne({ _id: userId }, { $set: set });
    await ConsentLog.insertMany(logs);
  }
}
