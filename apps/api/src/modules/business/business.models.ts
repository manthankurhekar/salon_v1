import { model, Schema, type InferSchemaType, type Types } from 'mongoose';

/** Everything about how SalonOS makes money lives here, in the database. Nothing is hard-coded. */

const planSchema = new Schema(
  {
    code: { type: String, required: true },
    name: { type: String, required: true },
    pricePaise: { type: Number, required: true },
    period: { type: String, enum: ['monthly', 'yearly'], required: true },
    trialDays: { type: Number, default: 0 },
    features: {
      maxStaff: { type: Number, required: true },
      maxServices: { type: Number, required: true },
      onlineBooking: { type: Boolean, default: true },
      whatsappReminders: { type: Boolean, default: false },
      premiumAnalytics: { type: Boolean, default: false },
      featuredSlots: { type: Number, default: 0 },
    },
    active: { type: Boolean, default: true },
    sortOrder: { type: Number, default: 0 },
  },
  { timestamps: true },
);
planSchema.index({ code: 1 }, { unique: true, name: 'uniq_plan_code' });
export type PlanDoc = InferSchemaType<typeof planSchema> & { _id: Types.ObjectId };
export const Plan = model('Plan', planSchema);

const listingProductSchema = new Schema(
  {
    code: { type: String, required: true },
    name: { type: String, required: true },
    kind: { type: String, enum: ['featured', 'premium'], required: true },
    placement: { type: String, enum: ['home_popular', 'search_top'], required: true },
    pricePaise: { type: Number, required: true },
    durationDays: { type: Number, required: true },
    active: { type: Boolean, default: true },
  },
  { timestamps: true },
);
listingProductSchema.index({ code: 1 }, { unique: true, name: 'uniq_listing_code' });
export type ListingProductDoc = InferSchemaType<typeof listingProductSchema> & { _id: Types.ObjectId };
export const ListingProduct = model('ListingProduct', listingProductSchema);

const salonListingSchema = new Schema(
  {
    salonId: { type: Schema.Types.ObjectId, ref: 'Salon', required: true },
    productId: { type: Schema.Types.ObjectId, ref: 'ListingProduct', required: true },
    kind: { type: String, enum: ['featured', 'premium'], required: true },
    startsAt: { type: Date, required: true },
    endsAt: { type: Date, required: true },
    pricePaise: { type: Number, required: true },
    status: { type: String, enum: ['active', 'cancelled'], default: 'active' },
  },
  { timestamps: true },
);
salonListingSchema.index({ salonId: 1, endsAt: -1 });
export const SalonListing = model('SalonListing', salonListingSchema);

const commissionRuleSchema = new Schema(
  {
    scope: { type: String, enum: ['global', 'plan', 'salon'], required: true },
    planId: { type: Schema.Types.ObjectId, ref: 'Plan', default: null },
    salonId: { type: Schema.Types.ObjectId, ref: 'Salon', default: null },
    source: { type: String, enum: ['online'], default: 'online' },
    type: { type: String, enum: ['percent', 'flat'], required: true },
    valueBps: { type: Number, default: null },
    valuePaise: { type: Number, default: null },
    capPaise: { type: Number, default: null },
    effectiveFrom: { type: Date, required: true },
    effectiveTo: { type: Date, default: null },
    active: { type: Boolean, default: true },
  },
  { timestamps: true },
);
commissionRuleSchema.index({ active: 1, scope: 1 });
export type CommissionRuleDoc = InferSchemaType<typeof commissionRuleSchema> & { _id: Types.ObjectId };
export const CommissionRule = model('CommissionRule', commissionRuleSchema);

const commissionEntrySchema = new Schema(
  {
    salonId: { type: Schema.Types.ObjectId, ref: 'Salon', required: true },
    appointmentId: { type: Schema.Types.ObjectId, ref: 'Appointment', required: true },
    ruleId: { type: Schema.Types.ObjectId, ref: 'CommissionRule', required: true },
    basePaise: { type: Number, required: true },
    amountPaise: { type: Number, required: true },
    status: { type: String, enum: ['accrued', 'invoiced', 'waived'], default: 'accrued' },
  },
  { timestamps: true },
);
commissionEntrySchema.index({ appointmentId: 1 }, { unique: true, name: 'uniq_commission_appointment' });
commissionEntrySchema.index({ salonId: 1, createdAt: -1 });
export const CommissionEntry = model('CommissionEntry', commissionEntrySchema);

const couponSchema = new Schema(
  {
    code: { type: String, required: true },
    type: { type: String, enum: ['percent', 'flat'], required: true },
    valueBps: { type: Number, default: null },
    valuePaise: { type: Number, default: null },
    maxDiscountPaise: { type: Number, default: null },
    minOrderPaise: { type: Number, default: null },
    firstBookingOnly: { type: Boolean, default: false },
    /** salon-local dates, inclusive */
    validFrom: { type: String, required: true },
    validTo: { type: String, required: true },
    usageLimit: { type: Number, default: null },
    usedCount: { type: Number, default: 0 },
    active: { type: Boolean, default: true },
  },
  { timestamps: true },
);
couponSchema.index({ code: 1 }, { unique: true, name: 'uniq_coupon_code' });
export type CouponDoc = InferSchemaType<typeof couponSchema> & { _id: Types.ObjectId };
export const Coupon = model('Coupon', couponSchema);

const promotionSchema = new Schema(
  {
    label: { type: String, default: 'Special offer' },
    title: { type: String, required: true },
    subtitle: { type: String, default: null },
    couponCode: { type: String, default: null },
    placement: { type: String, enum: ['home_banner'], default: 'home_banner' },
    validFrom: { type: String, required: true },
    validTo: { type: String, required: true },
    active: { type: Boolean, default: true },
  },
  { timestamps: true },
);
promotionSchema.index({ placement: 1, active: 1 });
export type PromotionDoc = InferSchemaType<typeof promotionSchema> & { _id: Types.ObjectId };
export const Promotion = model('Promotion', promotionSchema);

const platformSettingSchema = new Schema(
  { key: { type: String, required: true }, value: { type: Schema.Types.Mixed, required: true } },
  { timestamps: true },
);
platformSettingSchema.index({ key: 1 }, { unique: true, name: 'uniq_setting_key' });
export const PlatformSetting = model('PlatformSetting', platformSettingSchema);
