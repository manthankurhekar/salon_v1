import type { CouponDTO, couponBody } from '@salonos/shared';
import type { z } from 'zod';
import { Errors } from '../../lib/errors';
import type { CouponPatch } from './admin.schemas';
import { assertDateOrder, assertValueForType, conflictOnDuplicate } from './admin.util';
import { Coupon, type CouponDoc } from './business.models';
import { toCouponDTO } from './business.mapper';

/** Admin CRUD for coupons. (Checking/applying a coupon at booking time lives in coupons.* — another module.) */

const DUP = 'A coupon with this code already exists';

export async function listCoupons(): Promise<CouponDTO[]> {
  const docs = (await Coupon.find({}).sort({ createdAt: -1, _id: -1 }).lean()) as CouponDoc[];
  return docs.map(toCouponDTO);
}

export async function createCoupon(input: z.output<typeof couponBody>): Promise<CouponDTO> {
  assertValueForType(input);
  assertDateOrder(input.validFrom, input.validTo);
  const doc = await conflictOnDuplicate(DUP, () => Coupon.create(input));
  return toCouponDTO(doc.toObject() as CouponDoc);
}

export async function updateCoupon(id: string, input: CouponPatch): Promise<CouponDTO> {
  const cur = (await Coupon.findById(id).lean()) as CouponDoc | null;
  if (!cur) throw Errors.notFound('Coupon');
  assertValueForType({
    type: input.type ?? cur.type,
    valueBps: input.valueBps !== undefined ? input.valueBps : cur.valueBps,
    valuePaise: input.valuePaise !== undefined ? input.valuePaise : cur.valuePaise,
  });
  assertDateOrder(input.validFrom ?? cur.validFrom, input.validTo ?? cur.validTo);
  const doc = await conflictOnDuplicate(DUP, () =>
    Coupon.findByIdAndUpdate(id, { $set: input }, { returnDocument: 'after', runValidators: true }).lean(),
  );
  if (!doc) throw Errors.notFound('Coupon');
  return toCouponDTO(doc as CouponDoc);
}
