import type { PromotionDTO, promotionBody } from '@salonos/shared';
import type { z } from 'zod';
import { Errors } from '../../lib/errors';
import type { PromotionPatch } from './admin.schemas';
import { assertDateOrder } from './admin.util';
import { Promotion, type PromotionDoc } from './business.models';
import { toPromotionDTO } from './business.mapper';

/** Admin CRUD for promotions (the home banner). The public "active banner" read lives elsewhere. */

export async function listPromotions(): Promise<PromotionDTO[]> {
  const docs = (await Promotion.find({}).sort({ createdAt: -1, _id: -1 }).lean()) as PromotionDoc[];
  return docs.map(toPromotionDTO);
}

export async function createPromotion(input: z.output<typeof promotionBody>): Promise<PromotionDTO> {
  assertDateOrder(input.validFrom, input.validTo);
  const doc = await Promotion.create(input);
  return toPromotionDTO(doc.toObject() as PromotionDoc);
}

export async function updatePromotion(id: string, input: PromotionPatch): Promise<PromotionDTO> {
  const cur = (await Promotion.findById(id).lean()) as PromotionDoc | null;
  if (!cur) throw Errors.notFound('Promotion');
  assertDateOrder(input.validFrom ?? cur.validFrom, input.validTo ?? cur.validTo);
  const doc = await Promotion.findByIdAndUpdate(id, { $set: input }, { returnDocument: 'after', runValidators: true }).lean();
  if (!doc) throw Errors.notFound('Promotion');
  return toPromotionDTO(doc as PromotionDoc);
}
