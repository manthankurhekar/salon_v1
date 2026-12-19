import { model, Schema, type InferSchemaType, type Types } from 'mongoose';

const reviewSchema = new Schema(
  {
    salonId: { type: Schema.Types.ObjectId, ref: 'Salon', required: true },
    userId: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    appointmentId: { type: Schema.Types.ObjectId, ref: 'Appointment', default: null },
    authorName: { type: String, required: true },
    rating: { type: Number, required: true, min: 1, max: 5 },
    text: { type: String, default: null },
  },
  { timestamps: true },
);
reviewSchema.index({ salonId: 1, createdAt: -1 });
reviewSchema.index(
  { appointmentId: 1 },
  { unique: true, name: 'uniq_review_appointment', partialFilterExpression: { appointmentId: { $type: 'objectId' } } },
);

export type ReviewDoc = InferSchemaType<typeof reviewSchema> & { _id: Types.ObjectId; createdAt: Date };
export const Review = model('Review', reviewSchema);
