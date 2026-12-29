import { Model, Schema, model } from "mongoose";

/**
 * A track's play count, as its album page shows it. YouTube Music's radios list play
 * counts only for music videos, not for audio tracks, so they are looked up on the tracks'
 * album pages and kept a while: counts change slowly.
 */
export type TrackPlays = { id: string; views: number; at: Date };

type TrackPlaysModel = Model<TrackPlays>;

const trackPlaysSchema = new Schema<TrackPlays, TrackPlaysModel>({
  id: { type: String, required: true, unique: true },
  views: { type: Number, required: true },
  // looked up again after 30 days
  at: { type: Date, required: true, expires: 60 * 60 * 24 * 30 },
});

export const TrackPlaysModel = model<TrackPlays, TrackPlaysModel>(
  "TrackPlays",
  trackPlaysSchema
);
