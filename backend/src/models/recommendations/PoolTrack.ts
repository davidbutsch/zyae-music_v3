import { Model, Schema, model } from "mongoose";

import { Track } from "@/types";
import { trackSchema } from "../tracks";

/**
 * Where a candidate was found: a recommendation playlist, a liked track's radio, or a
 * radio asked for because the pool has little of a genre (see genreCandidates).
 */
export type PoolSource = {
  kind: "playlist" | "likedRadio" | "genre";
  /** the playlist's id, the liked track's, or the genre page's title */
  id: string;
  /** its place there (a radio's rank) */
  rank?: number;
};

/**
 * A track recommendations could be made from, kept so its audio can be analyzed (from
 * a 30 s excerpt) before it is ever played: see analyzeCandidatePool.
 */
export type PoolTrack = {
  id: string;
  track: Track;
  sources: PoolSource[];
  addedAt: Date;
  /** the last time its excerpt could not be had, so it waits before another try */
  failedAt?: Date;
};

type PoolTrackModel = Model<PoolTrack>;

const poolTrackSchema = new Schema<PoolTrack, PoolTrackModel>({
  id: { type: String, required: true, unique: true },
  track: { type: trackSchema, required: true },
  sources: [
    new Schema<PoolSource>(
      { kind: { type: String, required: true }, id: String, rank: Number },
      { _id: false }
    ),
  ],
  addedAt: { type: Date, required: true },
  failedAt: Date,
});

export const PoolTrackModel = model<PoolTrack, PoolTrackModel>(
  "PoolTrack",
  poolTrackSchema
);
