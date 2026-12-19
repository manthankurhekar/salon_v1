import { NOTIFICATION_CHANNELS, NOTIFICATION_STATUSES, NOTIFICATION_TYPES } from '@salonos/shared';
import { model, Schema, type InferSchemaType, type Types } from 'mongoose';

/** Outbox + send log. Rows are written in the same transaction as the booking change. */
const notificationSchema = new Schema(
  {
    salonId: { type: Schema.Types.ObjectId, ref: 'Salon', required: true },
    appointmentId: { type: Schema.Types.ObjectId, ref: 'Appointment', default: null },
    userId: { type: Schema.Types.ObjectId, ref: 'User', default: null },
    type: { type: String, enum: NOTIFICATION_TYPES, required: true },
    /** decided when sending: whatsapp | sms | console | none */
    channel: { type: String, enum: NOTIFICATION_CHANNELS, default: 'none' },
    to: { type: String, default: null },
    templateKey: { type: String, required: true },
    params: { type: Schema.Types.Mixed, default: {} },
    status: { type: String, enum: NOTIFICATION_STATUSES, default: 'queued' },
    attempts: { type: Number, default: 0 },
    error: { type: String, default: null },
    sendAfter: { type: Date, required: true },
    sentAt: { type: Date, default: null },
  },
  { timestamps: true },
);
notificationSchema.index({ status: 1, sendAfter: 1 });
notificationSchema.index({ appointmentId: 1, type: 1 });

export type NotificationDoc = InferSchemaType<typeof notificationSchema> & { _id: Types.ObjectId; createdAt: Date };
export const Notification = model('Notification', notificationSchema);
