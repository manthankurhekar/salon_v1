import { model, Schema, type InferSchemaType, type Types } from 'mongoose';

const staffSchema = new Schema(
  {
    salonId: { type: Schema.Types.ObjectId, ref: 'Salon', required: true },
    /** login linked to this stylist (a staff user, or the owner if they also cut hair) */
    userId: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    name: { type: String, required: true },
    initials: { type: String, required: true },
    title: { type: String, default: null },
    phone: { type: String, default: null },
    /** services this stylist can do (eligibility) */
    serviceIds: { type: [Schema.Types.ObjectId], default: [] },
    /** one entry per weekday; off = weekly off */
    workingHours: {
      type: [new Schema({ day: Number, start: String, end: String, off: Boolean }, { _id: false })],
      default: [],
    },
    /** repeating weekly breaks */
    breaks: {
      type: [new Schema({ days: [Number], start: String, end: String, label: { type: String, default: 'Break' } }, { _id: false })],
      default: [],
    },
    /** whole-day leave, inclusive date range in salon time */
    timeOff: {
      type: [new Schema({ from: String, to: String, reason: { type: String, default: null } })],
      default: [],
    },
    active: { type: Boolean, default: true },
    displayOrder: { type: Number, default: 0 },
  },
  { timestamps: true },
);
staffSchema.index({ salonId: 1, active: 1, displayOrder: 1 });

export type StaffDoc = InferSchemaType<typeof staffSchema> & { _id: Types.ObjectId };
export const Staff = model('Staff', staffSchema);
