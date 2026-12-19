import { SERVICE_CATEGORIES, SERVICE_GENDERS } from '@salonos/shared';
import { model, Schema, type InferSchemaType, type Types } from 'mongoose';

const serviceSchema = new Schema(
  {
    salonId: { type: Schema.Types.ObjectId, ref: 'Salon', required: true },
    name: { type: String, required: true },
    category: { type: String, enum: SERVICE_CATEGORIES, required: true },
    durationMin: { type: Number, required: true },
    pricePaise: { type: Number, required: true },
    gender: { type: String, enum: SERVICE_GENDERS, default: 'unisex' },
    description: { type: String, default: null },
    /** "deleting" a service only hides it, so old bookings still point to it */
    active: { type: Boolean, default: true },
    sortOrder: { type: Number, default: 0 },
  },
  { timestamps: true },
);
serviceSchema.index({ salonId: 1, active: 1, sortOrder: 1 });

export type ServiceDoc = InferSchemaType<typeof serviceSchema> & { _id: Types.ObjectId };
export const Service = model('Service', serviceSchema);
