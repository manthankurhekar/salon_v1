import type { ReviewDTO } from '@salonos/shared';
import type { ReviewDoc } from './review.model';

export function toReviewDTO(r: ReviewDoc): ReviewDTO {
  return {
    id: String(r._id),
    rating: r.rating,
    text: r.text ?? null,
    authorName: r.authorName,
    createdAt: r.createdAt.toISOString(),
  };
}
