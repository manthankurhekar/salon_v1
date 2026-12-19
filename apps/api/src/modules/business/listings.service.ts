import type { ListingProductDTO, listingProductBody } from '@salonos/shared';
import type { z } from 'zod';
import { clock } from '../../lib/clock';
import { withTxn } from '../../lib/db';
import { Errors } from '../../lib/errors';
import { Salon } from '../salons/salon.model';
import type { ListingProductPatch } from './admin.schemas';
import { conflictOnDuplicate } from './admin.util';
import { ListingProduct, SalonListing, type ListingProductDoc } from './business.models';
import { toListingProductDTO } from './business.mapper';

const DUP = 'A listing product with this code already exists';

export async function listListingProducts(): Promise<ListingProductDTO[]> {
  const docs = (await ListingProduct.find({}).sort({ createdAt: 1, _id: 1 }).lean()) as ListingProductDoc[];
  return docs.map(toListingProductDTO);
}

export async function createListingProduct(input: z.output<typeof listingProductBody>): Promise<ListingProductDTO> {
  const doc = await conflictOnDuplicate(DUP, () => ListingProduct.create(input));
  return toListingProductDTO(doc.toObject() as ListingProductDoc);
}

export async function updateListingProduct(id: string, input: ListingProductPatch): Promise<ListingProductDTO> {
  const doc = await conflictOnDuplicate(DUP, () =>
    ListingProduct.findByIdAndUpdate(id, { $set: input }, { returnDocument: 'after', runValidators: true }).lean(),
  );
  if (!doc) throw Errors.notFound('Listing product');
  return toListingProductDTO(doc as ListingProductDoc);
}

export interface SalonListingResult {
  salonId: string;
  featuredUntil: string | null;
  premiumUntil: string | null;
}

/**
 * Sells a listing product to a salon: records a SalonListing (startsAt defaults to now, ends durationDays later)
 * and moves salon.listing.featuredUntil / premiumUntil to the LATER of the old and new end (never shortens it).
 */
export async function setSalonListing(salonId: string, input: { productCode: string; startsAt?: Date }): Promise<SalonListingResult> {
  const product = (await ListingProduct.findOne({ code: input.productCode }).lean()) as ListingProductDoc | null;
  if (!product) throw Errors.notFound('Listing product');
  if (product.active === false) throw Errors.badRequest('This listing product is not active');
  const startsAt = input.startsAt ?? clock.now();
  const endsAt = new Date(startsAt.getTime() + product.durationDays * 86_400_000);
  const field = product.kind === 'featured' ? 'listing.featuredUntil' : 'listing.premiumUntil';

  return withTxn(async (session) => {
    const salon = await Salon.findOneAndUpdate({ _id: salonId }, { $max: { [field]: endsAt } }, { returnDocument: 'after', session })
      .select('listing')
      .lean();
    if (!salon) throw Errors.notFound('Salon');
    await SalonListing.create(
      [{ salonId, productId: product._id, kind: product.kind, startsAt, endsAt, pricePaise: product.pricePaise, status: 'active' }],
      { session },
    );
    return {
      salonId,
      featuredUntil: salon.listing?.featuredUntil ? salon.listing.featuredUntil.toISOString() : null,
      premiumUntil: salon.listing?.premiumUntil ? salon.listing.premiumUntil.toISOString() : null,
    };
  });
}
