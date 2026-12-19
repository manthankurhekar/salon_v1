import { ACCOUNT_TYPES, ROLES } from '@salonos/shared';
import { model, Schema, type InferSchemaType, type Types } from 'mongoose';

const consentPart = new Schema(
  { granted: { type: Boolean, default: false }, at: { type: Date, default: null }, source: { type: String, default: null } },
  { _id: false },
);

const userSchema = new Schema(
  {
    accountType: { type: String, enum: ACCOUNT_TYPES, required: true },
    role: { type: String, enum: ROLES, required: true },
    name: { type: String, default: '' },
    /** E.164 "+91XXXXXXXXXX" */
    phone: { type: String, required: true },
    email: { type: String, default: null },
    passwordHash: { type: String, default: null },
    phoneVerifiedAt: { type: Date, default: null },
    salonId: { type: Schema.Types.ObjectId, ref: 'Salon', default: null },
    staffId: { type: Schema.Types.ObjectId, ref: 'Staff', default: null },
    consent: {
      whatsapp: { type: consentPart, default: () => ({}) },
      sms: { type: consentPart, default: () => ({}) },
    },
    favouriteSalonIds: { type: [Schema.Types.ObjectId], default: [] },
    mustChangePassword: { type: Boolean, default: false },
    status: { type: String, enum: ['active', 'disabled'], default: 'active' },
    lastLoginAt: { type: Date, default: null },
  },
  { timestamps: true },
);
userSchema.index({ accountType: 1, phone: 1 }, { unique: true, name: 'uniq_account_phone' });
userSchema.index(
  { accountType: 1, email: 1 },
  { unique: true, name: 'uniq_account_email', partialFilterExpression: { email: { $type: 'string' } } },
);
userSchema.index({ salonId: 1, role: 1 });

export type UserDoc = InferSchemaType<typeof userSchema> & { _id: Types.ObjectId; createdAt: Date; updatedAt: Date };
export const User = model('User', userSchema);
