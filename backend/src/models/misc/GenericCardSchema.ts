import { Model, Schema } from "mongoose";

import { GenericCard } from "@/types";
import { reqString } from "../utils";
import { thumbnailSchema } from "../misc";

export type GenericCardSchema = GenericCard;

type GenericCardModel = Model<GenericCardSchema>;

export const genericCardSchema = new Schema<
  GenericCardSchema,
  GenericCardModel
>(
  {
    id: reqString,
    thumbnails: [thumbnailSchema],
    type: {
      type: String,
      enum: ["playlist", "artist", "album", "genre"],
      required: true,
    },
    title: reqString,
    sub: reqString,
    lastPlayedAt: Date,
    // a YouTube playlist's, as it was when saved (the user's own are counted live)
    trackCount: Number,
  },
  { _id: false }
);
