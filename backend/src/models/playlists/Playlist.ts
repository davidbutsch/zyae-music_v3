import { Model, Schema, Types, model } from "mongoose";
import {
  accessControlListSchema,
  paletteColorSchema,
  thumbnailSchema,
} from "../misc";
import { reqNum, reqString } from "../utils";

import { Playlist } from "@/types";
import { trackSchema } from "../tracks";

export interface PlaylistSchema extends Playlist {
  _id?: Types.ObjectId;
}

type PlaylistModel = Model<PlaylistSchema>;

export const playlistSchema = new Schema<PlaylistSchema, PlaylistModel>({
  _id: Schema.Types.ObjectId,
  id: reqString,
  description: String,
  title: reqString,
  palette: [paletteColorSchema],
  author: new Schema<PlaylistSchema["author"]>(
    {
      id: String,
      name: reqString,
    },
    { _id: false }
  ),
  year: reqString,
  trackCount: reqNum,
  duration: reqString,
  thumbnails: [thumbnailSchema],
  banner: String,
  tracks: [trackSchema],
  compressed: Boolean,
  permissions: accessControlListSchema,
  cover: new Schema<NonNullable<PlaylistSchema["cover"]>>(
    {
      kind: { type: String, enum: ["tracks", "mix", "radio", "newReleases", "gradient", "discover", "mood"], required: true },
      key: String,
    },
    { _id: false }
  ),
  radio: new Schema<NonNullable<PlaylistSchema["radio"]>>(
    {
      seedId: reqString,
      userId: { type: String, default: null },
      builtAt: Date,
      usedAt: Date,
      version: Number,
      mainstream: Schema.Types.Mixed,
    },
    { _id: false }
  ),
});

// a user's radio for a track is found by the two
playlistSchema.index(
  { "radio.userId": 1, "radio.seedId": 1 },
  { partialFilterExpression: { radio: { $exists: true } } }
);

export const PlaylistModel = model<PlaylistSchema, PlaylistModel>(
  "Playlist",
  playlistSchema
);
