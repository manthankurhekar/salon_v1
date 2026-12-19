import { model, Schema, type ClientSession } from 'mongoose';

/** Gap-free-ish sequences, e.g. invoice numbers per salon per year. */
const counterSchema = new Schema({ _id: { type: String, required: true }, seq: { type: Number, default: 0 } }, { versionKey: false });
export const Counter = model('Counter', counterSchema);

export async function nextSeq(key: string, session?: ClientSession): Promise<number> {
  const doc = await Counter.findOneAndUpdate({ _id: key }, { $inc: { seq: 1 } }, { upsert: true, returnDocument: 'after', session }).lean();
  return doc!.seq;
}
