import { OTP_PURPOSES } from '@salonos/shared';
import { model, Schema, type InferSchemaType, type Types } from 'mongoose';

const otpChallengeSchema = new Schema(
  {
    phone: { type: String, required: true },
    purpose: { type: String, enum: OTP_PURPOSES, required: true },
    /** HMAC-SHA256 of the code; the code itself is never stored */
    codeHash: { type: String, required: true },
    attempts: { type: Number, default: 0 },
    /** the code works until this time (5 minutes) */
    expiresAt: { type: Date, required: true },
    consumedAt: { type: Date, default: null },
    /** row kept for an hour so per-phone hourly limits can be counted; TTL deletes it after */
    purgeAt: { type: Date, required: true },
  },
  { timestamps: true },
);
otpChallengeSchema.index({ phone: 1, purpose: 1, createdAt: -1 });
otpChallengeSchema.index({ purgeAt: 1 }, { expireAfterSeconds: 0, name: 'ttl_purgeAt' });

export type OtpChallengeDoc = InferSchemaType<typeof otpChallengeSchema> & { _id: Types.ObjectId; createdAt: Date };
export const OtpChallenge = model('OtpChallenge', otpChallengeSchema);
