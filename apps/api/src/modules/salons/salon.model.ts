import { DEFAULT_TIMEZONE, SALON_STATUSES } from '@salonos/shared';
import { model, Schema, type InferSchemaType, type Types } from 'mongoose';

const pointSchema = new Schema(
  { type: { type: String, enum: ['Point'], required: true }, coordinates: { type: [Number], required: true } },
  { _id: false },
);

const salonSchema = new Schema(
  {
    ownerId: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    name: { type: String, required: true },
    slug: { type: String, required: true },
    description: { type: String, default: null },
    phone: { type: String, required: true },
    address: {
      type: new Schema(
        { line1: String, area: String, city: String, state: String, pincode: String },
        { _id: false },
      ),
      required: true,
    },
    /** GeoJSON point [lng, lat]. Left unset (NOT an empty array) until known: the 2dsphere index rejects empty points. */
    location: { type: pointSchema, default: undefined },
    timezone: { type: String, default: DEFAULT_TIMEZONE },
    openingHours: {
      type: [new Schema({ day: Number, open: String, close: String, closed: Boolean }, { _id: false })],
      default: [],
    },
    holidays: { type: [new Schema({ date: String, reason: { type: String, default: null } }, { _id: false })], default: [] },
    settings: {
      bufferAfterMin: { type: Number, default: 0 },
      minLeadTimeMin: { type: Number, default: 30 },
      maxAdvanceDays: { type: Number, default: 30 },
      autoConfirmOnline: { type: Boolean, default: true },
      approvalTimeoutMin: { type: Number, default: 60 },
      cancellationWindowMin: { type: Number, default: 120 },
      gstRateBps: { type: Number, default: 0 },
    },
    categories: { type: [String], default: [] },
    /** lower-case words from the name, services and categories; used by search inside $geoNear.query */
    searchKeywords: { type: [String], default: [] },
    photos: { type: [String], default: [] },
    priceFromPaise: { type: Number, default: null },
    ratingAvg: { type: Number, default: 0 },
    ratingCount: { type: Number, default: 0 },
    status: { type: String, enum: SALON_STATUSES, default: 'draft' },
    subscription: {
      planId: { type: Schema.Types.ObjectId, ref: 'Plan', default: null },
      status: { type: String, enum: ['trial', 'active', 'past_due', 'cancelled'], default: 'trial' },
      currentPeriodEnd: { type: Date, default: null },
    },
    listing: {
      featuredUntil: { type: Date, default: null },
      premiumUntil: { type: Date, default: null },
    },
    /** short prefix for invoice numbers, e.g. "LUX" */
    invoicePrefix: { type: String, default: 'INV' },
  },
  { timestamps: true },
);
salonSchema.index({ slug: 1 }, { unique: true, name: 'uniq_slug' });
salonSchema.index({ location: '2dsphere' }, { name: 'geo_location' });
salonSchema.index({ ownerId: 1 });
salonSchema.index({ status: 1, searchKeywords: 1 });

export type SalonDoc = InferSchemaType<typeof salonSchema> & { _id: Types.ObjectId; createdAt: Date; updatedAt: Date };
export const Salon = model('Salon', salonSchema);
