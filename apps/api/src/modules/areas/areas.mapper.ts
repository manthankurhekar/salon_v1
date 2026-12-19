import type { AreaDTO, PromotionDTO } from '@salonos/shared';
import type { Types } from 'mongoose';

export function toAreaDTO(a: { _id: Types.ObjectId | string; name: string; city: string; location?: { coordinates?: number[] | null } | null }): AreaDTO {
  const [lng, lat] = a.location?.coordinates ?? [];
  return { id: String(a._id), name: a.name, city: a.city, lat: lat ?? 0, lng: lng ?? 0 };
}

export function toPromotionDTO(p: {
  _id: Types.ObjectId | string;
  label?: string | null;
  title: string;
  subtitle?: string | null;
  couponCode?: string | null;
}): PromotionDTO {
  return { id: String(p._id), label: p.label ?? 'Special offer', title: p.title, subtitle: p.subtitle ?? null, couponCode: p.couponCode ?? null };
}
