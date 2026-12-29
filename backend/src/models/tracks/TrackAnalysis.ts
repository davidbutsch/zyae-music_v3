import { Model, Schema, model } from "mongoose";

import { TrackAnalysis } from "@/types";

type TrackAnalysisModel = Model<TrackAnalysis>;

export const trackAnalysisSchema = new Schema<TrackAnalysis, TrackAnalysisModel>({
  trackId: { type: String, required: true, unique: true },
  state: { type: String, enum: ["done", "failed"], required: true },
  version: Number,
  model: String,
  embedding: [Number],
  patches: Number,
  genre: String,
  topStyles: [
    new Schema(
      { label: String, genre: String, style: String, score: Number },
      { _id: false }
    ),
  ],
  topMoods: [new Schema({ mood: String, score: Number }, { _id: false })],
  seconds: Number,
  excerpt: Boolean,
  error: String,
  analyzedAt: { type: Date, required: true },
});

export const TrackAnalysisModel = model<TrackAnalysis, TrackAnalysisModel>(
  "TrackAnalysis",
  trackAnalysisSchema
);
