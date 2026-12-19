import { APPOINTMENT_SOURCES, APPOINTMENT_STATUSES, PAYMENT_STATUSES } from '@salonos/shared';
import { model, Schema, type InferSchemaType, type Types } from 'mongoose';

const appointmentSchema = new Schema(
  {
    salonId: { type: Schema.Types.ObjectId, ref: 'Salon', required: true },
    stylistId: { type: Schema.Types.ObjectId, ref: 'Staff', required: true },
    source: { type: String, enum: APPOINTMENT_SOURCES, required: true },
    status: { type: String, enum: APPOINTMENT_STATUSES, required: true },
    anyStylistRequested: { type: Boolean, default: false },
    overrideRules: { type: Boolean, default: false },
    customer: {
      salonCustomerId: { type: Schema.Types.ObjectId, ref: 'SalonCustomer', default: null },
      userId: { type: Schema.Types.ObjectId, ref: 'User', default: null },
      name: { type: String, required: true },
      phone: { type: String, default: null },
    },
    /** copied at booking time so later price changes don't rewrite history */
    items: {
      type: [new Schema({ serviceId: Schema.Types.ObjectId, name: String, durationMin: Number, pricePaise: Number }, { _id: false })],
      required: true,
    },
    startAt: { type: Date, required: true },
    /** real end = start + total duration (shown to the customer) */
    endAt: { type: Date, required: true },
    /** held end = start + blocksNeeded × 15 min (includes buffer) */
    blockEndAt: { type: Date, required: true },
    totalDurationMin: { type: Number, required: true },
    subtotalPaise: { type: Number, required: true },
    discountPaise: { type: Number, default: 0 },
    totalPaise: { type: Number, required: true },
    couponCode: { type: String, default: null },
    notes: { type: String, default: null },
    pendingExpiresAt: { type: Date, default: null },
    cancellation: {
      by: { type: String, enum: ['customer', 'salon', 'system', null], default: null },
      reason: { type: String, default: null },
      at: { type: Date, default: null },
    },
    rescheduledFrom: { type: Date, default: null },
    idempotencyKey: { type: String, default: null },
    history: {
      type: [new Schema({ at: Date, byUserId: { type: Schema.Types.ObjectId, default: null }, action: String, note: { type: String, default: null } }, { _id: false })],
      default: [],
    },
    paymentStatus: { type: String, enum: PAYMENT_STATUSES, default: 'unpaid' },
    invoiceId: { type: Schema.Types.ObjectId, ref: 'Invoice', default: null },
    reviewed: { type: Boolean, default: false },
    completedAt: { type: Date, default: null },
  },
  { timestamps: true },
);
appointmentSchema.index({ salonId: 1, startAt: 1 });
appointmentSchema.index({ stylistId: 1, startAt: 1 });
appointmentSchema.index({ 'customer.userId': 1, startAt: -1 });
appointmentSchema.index({ 'customer.salonCustomerId': 1, startAt: -1 });
appointmentSchema.index({ status: 1, pendingExpiresAt: 1 });
appointmentSchema.index(
  { 'customer.userId': 1, idempotencyKey: 1 },
  { unique: true, name: 'uniq_idempotency', partialFilterExpression: { idempotencyKey: { $type: 'string' } } },
);

export type AppointmentDoc = InferSchemaType<typeof appointmentSchema> & { _id: Types.ObjectId; createdAt: Date; updatedAt: Date };
export const Appointment = model('Appointment', appointmentSchema);
