import { Model, Schema, model } from "mongoose";

import { Listen } from "@/types";
import { trackSchema } from "../tracks";

type ListenModel = Model<Listen>;

export const listenSchema = new Schema<Listen, ListenModel>({
  userId: { type: Schema.Types.ObjectId, required: true },
  track: { type: trackSchema, required: true },
  listenedSeconds: { type: Number, required: true },
  durationSeconds: { type: Number, required: true },
  ended: { type: Boolean, required: true },
  source: new Schema({ id: String, type: String }, { _id: false }),
  // listens older than a year no longer say much about current taste
  at: { type: Date, required: true, expires: 60 * 60 * 24 * 365 },
});

listenSchema.index({ userId: 1, at: -1 });

export const ListenModel = model<Listen, ListenModel>("Listen", listenSchema);
