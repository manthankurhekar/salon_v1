import { model, Schema, type InferSchemaType, type Types } from 'mongoose';

/** Append-only record of every consent change (proof of consent). Never updated or deleted by the app. */
const consentLogSchema = new Schema(
  {
    userId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    phone: { type: String, required: true },
    channel: { type: String, enum: ['whatsapp', 'sms'], required: true },
    granted: { type: Boolean, required: true },
    source: { type: String, required: true },
    at: { type: Date, required: true },
  },
  { timestamps: false },
);
consentLogSchema.index({ userId: 1, at: -1 });

export type ConsentLogDoc = InferSchemaType<typeof consentLogSchema> & { _id: Types.ObjectId };
export const ConsentLog = model('ConsentLog', consentLogSchema);
