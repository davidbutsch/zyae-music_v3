import { Model, Schema, model } from "mongoose";

import { TasteProfile } from "@/types";
import { trackSchema } from "../tracks";

type TasteProfileModel = Model<TasteProfile>;

const weightedTrackSchema = new Schema(
  { track: { type: trackSchema, required: true }, weight: Number },
  { _id: false }
);

const mixSlotSchema = new Schema(
  {
    playlistId: String,
    active: Boolean,
    trackIds: [String],
    artists: [String],
    anchor: String,
    genre: String,
    relevance: Number,
  },
  { _id: false }
);

export const tasteProfileSchema = new Schema<TasteProfile, TasteProfileModel>({
  userId: { type: Schema.Types.ObjectId, required: true, unique: true },
  builtAt: Date,
  listensSinceBuild: { type: Number, default: 0 },
  artists: [
    new Schema({ id: String, name: String, weight: Number }, { _id: false }),
  ],
  seeds: [weightedTrackSchema],
  neighbourhood: [weightedTrackSchema],
  trackScores: [new Schema({ id: String, score: Number }, { _id: false })],
  mixes: [mixSlotSchema],
  genreMixes: [mixSlotSchema],
  releasesMix: new Schema(
    {
      playlistId: String,
      active: Boolean,
      releaseIds: [String],
      artists: [String],
    },
    { _id: false }
  ),
  removed: [
    new Schema(
      { type: { type: String }, id: String, name: String, at: Date },
      { _id: false }
    ),
  ],
  releasesSeen: [new Schema({ id: String, at: Date }, { _id: false })],
  // cards and tracks only shown back to the client: no need to describe them field by field
  feed: Schema.Types.Mixed,
  genres: Schema.Types.Mixed,
  discover: Schema.Types.Mixed,
  moods: Schema.Types.Mixed,
  moodChoices: [
    new Schema({ params: String, picked: Boolean, at: Date }, { _id: false }),
  ],
  home: Schema.Types.Mixed,
});

export const TasteProfileModel = model<TasteProfile, TasteProfileModel>(
  "TasteProfile",
  tasteProfileSchema
);
