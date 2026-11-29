import mongoose, { Schema } from 'mongoose';

export interface ICounter {
  _id: string;
  seq: number;
}

const CounterSchema = new Schema<ICounter>(
  {
    _id: { type: String, required: true },
    seq: { type: Number, default: 0 },
  },
  {
    collection: 'counters',
    timestamps: false,
    versionKey: false,
  }
);

export const CounterModel = mongoose.model<ICounter>('Counter', CounterSchema);

export async function getNextSequence(name: string, session?: mongoose.ClientSession): Promise<number> {
  const result = await CounterModel.findByIdAndUpdate(
    name,
    { $inc: { seq: 1 } },
    { new: true, upsert: true, session }
  );
  return result.seq;
}

export function formatClientCode(seq: number): string {
  return `CL-${seq.toString().padStart(6, '0')}`;
}

export function formatReceiptNo(seq: number, year: number = new Date().getFullYear()): string {
  return `RC-${year}-${seq.toString().padStart(6, '0')}`;
}
