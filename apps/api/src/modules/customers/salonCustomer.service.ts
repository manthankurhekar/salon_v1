import type { ClientSession } from 'mongoose';
import { SalonCustomer } from './salonCustomer.model';

/**
 * Finds or creates the salon's client record for a booking (inside the booking transaction).
 * With a phone: one record per (salon, phone); the latest non-empty name wins, and an app user gets linked.
 * Without a phone (some walk-ins): always a new record — the partial unique index never clashes on "no phone".
 */
export async function upsertSalonCustomer(
  session: ClientSession,
  input: { salonId: string; name: string; phone?: string | null; userId?: string | null },
): Promise<string> {
  if (!input.phone) {
    const [doc] = await SalonCustomer.create([{ salonId: input.salonId, name: input.name, userId: input.userId ?? null }], { session });
    return String(doc!._id);
  }
  const set: Record<string, unknown> = {};
  if (input.name) set.name = input.name;
  if (input.userId) set.userId = input.userId;
  const doc = await SalonCustomer.findOneAndUpdate(
    { salonId: input.salonId, phone: input.phone },
    { $set: set, $setOnInsert: { salonId: input.salonId, phone: input.phone } },
    { upsert: true, returnDocument: 'after', session },
  ).lean();
  return String(doc!._id);
}

/** Called when a visit is completed (inside that transaction). */
export async function recordVisit(session: ClientSession, salonCustomerId: string, at: Date, spentPaise: number): Promise<void> {
  await SalonCustomer.updateOne(
    { _id: salonCustomerId },
    { $inc: { visits: 1, totalSpentPaise: spentPaise }, $max: { lastVisitAt: at } },
    { session },
  );
}
