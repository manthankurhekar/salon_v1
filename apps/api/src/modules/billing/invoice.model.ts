import { INVOICE_STATUSES, PAYMENT_METHODS } from '@salonos/shared';
import { model, Schema, type InferSchemaType, type Types } from 'mongoose';

const invoiceSchema = new Schema(
  {
    salonId: { type: Schema.Types.ObjectId, ref: 'Salon', required: true },
    appointmentId: { type: Schema.Types.ObjectId, ref: 'Appointment', default: null },
    number: { type: String, required: true },
    customer: { name: { type: String, required: true }, phone: { type: String, default: null }, salonCustomerId: { type: Schema.Types.ObjectId, default: null } },
    items: { type: [new Schema({ name: String, qty: Number, unitPaise: Number, totalPaise: Number }, { _id: false })], default: [] },
    subtotalPaise: { type: Number, required: true },
    discountPaise: { type: Number, default: 0 },
    taxPaise: { type: Number, default: 0 },
    totalPaise: { type: Number, required: true },
    paidPaise: { type: Number, default: 0 },
    status: { type: String, enum: INVOICE_STATUSES, default: 'draft' },
    payments: {
      type: [new Schema({ method: { type: String, enum: PAYMENT_METHODS }, amountPaise: Number, provider: String, ref: String, at: Date }, { _id: false })],
      default: [],
    },
  },
  { timestamps: true },
);
invoiceSchema.index({ salonId: 1, number: 1 }, { unique: true, name: 'uniq_salon_invoice_number' });
invoiceSchema.index({ salonId: 1, createdAt: -1 });
// One LIVE invoice per booking. Void invoices are left out, so a booking can be billed again after a void.
invoiceSchema.index(
  { appointmentId: 1 },
  {
    unique: true,
    name: 'uniq_invoice_appointment',
    partialFilterExpression: { appointmentId: { $type: 'objectId' }, status: { $in: ['draft', 'paid'] } },
  },
);

export type InvoiceDoc = InferSchemaType<typeof invoiceSchema> & { _id: Types.ObjectId; createdAt: Date };
export const Invoice = model('Invoice', invoiceSchema);
