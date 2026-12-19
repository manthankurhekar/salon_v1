import { model, Schema, type InferSchemaType, type Types } from 'mongoose';
import { SLOT_INDEX_NAME } from '../../lib/db';

/**
 * One row per 15 minutes of a stylist's time that a booking holds.
 * The unique index on (stylistId, slotStart) is THE double-booking guard: MongoDB refuses a second row
 * for the same stylist and time, however many requests arrive at once.
 */
const slotBlockSchema = new Schema(
  {
    salonId: { type: Schema.Types.ObjectId, ref: 'Salon', required: true },
    stylistId: { type: Schema.Types.ObjectId, ref: 'Staff', required: true },
    slotStart: { type: Date, required: true },
    appointmentId: { type: Schema.Types.ObjectId, ref: 'Appointment', required: true },
  },
  { timestamps: false, versionKey: false },
);
slotBlockSchema.index({ stylistId: 1, slotStart: 1 }, { unique: true, name: SLOT_INDEX_NAME });
slotBlockSchema.index({ appointmentId: 1 });
// Separate single-field TTL index (MongoDB doesn't allow TTL on compound indexes): drops blocks 90 days after they pass.
slotBlockSchema.index({ slotStart: 1 }, { expireAfterSeconds: 90 * 24 * 3600, name: 'ttl_slotStart' });

export type SlotBlockDoc = InferSchemaType<typeof slotBlockSchema> & { _id: Types.ObjectId };
export const SlotBlock = model('SlotBlock', slotBlockSchema);
