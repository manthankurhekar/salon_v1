import { model, Schema, type InferSchemaType, type Types } from 'mongoose';

/** City areas with coordinates, so customers can pick a location without a paid maps API. */
const areaSchema = new Schema(
  {
    name: { type: String, required: true },
    city: { type: String, required: true },
    location: {
      type: new Schema({ type: { type: String, enum: ['Point'], required: true }, coordinates: { type: [Number], required: true } }, { _id: false }),
      required: true,
    },
    sortOrder: { type: Number, default: 0 },
  },
  { timestamps: false },
);
areaSchema.index({ location: '2dsphere' }, { name: 'geo_area' });
areaSchema.index({ city: 1, name: 1 }, { unique: true, name: 'uniq_city_area' });

export type AreaDoc = InferSchemaType<typeof areaSchema> & { _id: Types.ObjectId };
export const Area = model('Area', areaSchema);
