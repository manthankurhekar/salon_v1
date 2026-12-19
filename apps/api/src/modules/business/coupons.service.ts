import { applyBps, DEFAULT_TIMEZONE, todayIn, type CouponCheckDTO } from '@salonos/shared';
import type { ClientSession } from 'mongoose';
import { clock } from '../../lib/clock';
import { AppError } from '../../lib/errors';
import { Appointment } from '../appointments/appointment.model';
import { Coupon, type CouponDoc } from './business.models';

export interface CouponResult {
  coupon: CouponDoc;
  discountPaise: number;
}

/** Why a code can't be used, in words a customer understands; null when it can. */
async function problemWith(
  coupon: CouponDoc | null,
  subtotalPaise: number,
  userId: string | null,
  tz: string,
  session?: ClientSession,
): Promise<string | null> {
  if (!coupon || !coupon.active) return 'This code is not valid';
  const today = todayIn(tz, clock.now());
  if (today < coupon.validFrom || today > coupon.validTo) return 'This code has expired';
  if (coupon.usageLimit != null && coupon.usedCount >= coupon.usageLimit) return 'This code has been fully used';
  if (coupon.minOrderPaise != null && subtotalPaise < coupon.minOrderPaise) return 'Add more services to use this code';
  if (coupon.firstBookingOnly && userId) {
    const before = await Appointment.exists({
      'customer.userId': userId,
      status: { $nin: ['cancelled', 'rejected', 'expired'] },
    }).session(session ?? null);
    if (before) return 'This code is only for your first booking';
  }
  return null;
}

function discountFor(coupon: CouponDoc, subtotalPaise: number): number {
  const raw = coupon.type === 'percent' ? applyBps(subtotalPaise, coupon.valueBps ?? 0) : (coupon.valuePaise ?? 0);
  const capped = coupon.maxDiscountPaise != null ? Math.min(raw, coupon.maxDiscountPaise) : raw;
  return Math.max(0, Math.min(capped, subtotalPaise));
}

/** Preview for the booking screen (never throws for a bad code). */
export async function checkCoupon(code: string, subtotalPaise: number, userId: string | null, tz = DEFAULT_TIMEZONE): Promise<CouponCheckDTO> {
  const coupon = (await Coupon.findOne({ code: code.toUpperCase() }).lean()) as CouponDoc | null;
  const problem = await problemWith(coupon, subtotalPaise, userId, tz);
  if (problem || !coupon) {
    return { valid: false, code: code.toUpperCase(), discountPaise: 0, subtotalPaise, totalPaise: subtotalPaise, message: problem ?? 'This code is not valid' };
  }
  const discountPaise = discountFor(coupon, subtotalPaise);
  return {
    valid: true,
    code: coupon.code,
    discountPaise,
    subtotalPaise,
    totalPaise: subtotalPaise - discountPaise,
    message: `You save ₹${Math.round(discountPaise / 100)}`,
  };
}

/**
 * Inside the booking transaction: checks the code again and counts one use atomically
 * (the conditional update makes the usage limit safe under parallel bookings).
 */
export async function redeemCoupon(
  session: ClientSession,
  code: string,
  subtotalPaise: number,
  userId: string | null,
  tz: string,
): Promise<CouponResult> {
  const coupon = (await Coupon.findOne({ code: code.toUpperCase() }).session(session).lean()) as CouponDoc | null;
  const problem = await problemWith(coupon, subtotalPaise, userId, tz, session);
  if (problem || !coupon) throw new AppError(400, 'BAD_REQUEST', problem ?? 'This code is not valid');
  const filter: Record<string, unknown> = { _id: coupon._id, active: true };
  if (coupon.usageLimit != null) filter.usedCount = { $lt: coupon.usageLimit };
  const res = await Coupon.updateOne(filter, { $inc: { usedCount: 1 } }, { session });
  if (res.modifiedCount === 0) throw new AppError(409, 'CONFLICT', 'This code has been fully used');
  return { coupon, discountPaise: discountFor(coupon, subtotalPaise) };
}
