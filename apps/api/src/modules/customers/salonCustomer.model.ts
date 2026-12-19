import { model, Schema, type InferSchemaType, type Types } from 'mongoose';

/** The salon's own client list. Created/updated by every booking and walk-in. */
const salonCustomerSchema = new Schema(
  {
    salonId: { type: Schema.Types.ObjectId, ref: 'Salon', required: true },
    name: { type: String, required: true },
    /** optional: walk-ins may not give one. Unset (not null) when missing. */
    phone: { type: String, default: undefined },
    userId: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    visits: { type: Number, default: 0 },
    lastVisitAt: { type: Date, default: null },
    totalSpentPaise: { type: Number, default: 0 },
    notes: { type: String, default: null },
  },
  { timestamps: true },
);
// Unique only where a phone exists, so many phone-less walk-ins never clash.
salonCustomerSchema.index(
  { salonId: 1, phone: 1 },
  { unique: true, name: 'uniq_salon_phone', partialFilterExpression: { phone: { $type: 'string' } } },
);
salonCustomerSchema.index({ salonId: 1, lastVisitAt: -1 });
salonCustomerSchema.index({ salonId: 1, name: 1 });

export type SalonCustomerDoc = InferSchemaType<typeof salonCustomerSchema> & { _id: Types.ObjectId };
export const SalonCustomer = model('SalonCustomer', salonCustomerSchema);
