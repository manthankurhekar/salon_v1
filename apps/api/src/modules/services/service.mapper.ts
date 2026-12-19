import type { ServiceCategory, ServiceDTO, ServiceGender } from '@salonos/shared';
import type { Types } from 'mongoose';

export interface ServiceLike {
  _id: Types.ObjectId | string;
  salonId: Types.ObjectId | string;
  name: string;
  category: string;
  durationMin: number;
  pricePaise: number;
  gender?: string | null;
  description?: string | null;
  active?: boolean | null;
  sortOrder?: number | null;
}

export function toServiceDTO(s: ServiceLike): ServiceDTO {
  return {
    id: String(s._id),
    salonId: String(s.salonId),
    name: s.name,
    category: s.category as ServiceCategory,
    durationMin: s.durationMin,
    pricePaise: s.pricePaise,
    gender: (s.gender ?? 'unisex') as ServiceGender,
    description: s.description ?? null,
    active: s.active !== false,
    sortOrder: s.sortOrder ?? 0,
  };
}
