import type { ReviewDTO } from '@salonos/shared';
import type { ClientSession, Types } from 'mongoose';
import { clock } from '../../lib/clock';
import { errCode, withTxn } from '../../lib/db';
import { Errors } from '../../lib/errors';
import { Appointment, type AppointmentDoc } from '../appointments/appointment.model';
import { Salon } from '../salons/salon.model';
import { User } from '../users/user.model';
import { toReviewDTO } from './review.mapper';
import { Review, type ReviewDoc } from './review.model';

const ALREADY = 'You have already reviewed this visit';

/** Recomputes the salon's stored rating (average to 1 decimal, and count) from all of its reviews. */
export async function recomputeSalonRating(session: ClientSession, salonId: Types.ObjectId): Promise<{ ratingAvg: number; ratingCount: number }> {
  const [agg] = await Review.aggregate<{ avg: number; count: number }>([
    { $match: { salonId } },
    { $group: { _id: null, avg: { $avg: '$rating' }, count: { $sum: 1 } } },
  ]).session(session);
  const ratingCount = agg?.count ?? 0;
  const ratingAvg = ratingCount ? Math.round((agg!.avg ?? 0) * 10) / 10 : 0;
  await Salon.updateOne({ _id: salonId }, { $set: { ratingAvg, ratingCount } }, { session });
  return { ratingAvg, ratingCount };
}

/**
 * A customer reviews their own completed visit, once. One transaction: create the review, mark the booking
 * reviewed (conditional, so two taps can't both pass), recompute the salon's rating.
 */
export async function createReview(userId: string, appointmentId: string, input: { rating: number; text?: string }): Promise<ReviewDTO> {
  const user = await User.findById(userId).select('name').lean();
  const authorName = user?.name?.trim() || 'Customer';
  try {
    const review = await withTxn(async (session) => {
      const appt = (await Appointment.findOne({ _id: appointmentId, 'customer.userId': userId })
        .session(session)
        .lean()) as AppointmentDoc | null;
      if (!appt) throw Errors.notFound('Booking');
      if (appt.status !== 'completed') throw Errors.conflict('You can review a visit only after it is completed');
      if (appt.reviewed) throw Errors.conflict(ALREADY);

      const marked = await Appointment.updateOne(
        { _id: appt._id, status: 'completed', reviewed: { $ne: true } },
        { $set: { reviewed: true } },
        { session },
      );
      if (marked.modifiedCount !== 1) throw Errors.conflict(ALREADY);
      const [doc] = await Review.create(
        [
          {
            salonId: appt.salonId,
            userId,
            appointmentId: appt._id,
            authorName,
            rating: input.rating,
            text: input.text ? input.text : null,
            createdAt: clock.now(),
          },
        ],
        { session },
      );
      await recomputeSalonRating(session, appt.salonId);
      return doc!.toObject() as ReviewDoc;
    });
    return toReviewDTO(review);
  } catch (e) {
    if (errCode(e) === 11000) throw Errors.conflict(ALREADY);
    throw e;
  }
}
