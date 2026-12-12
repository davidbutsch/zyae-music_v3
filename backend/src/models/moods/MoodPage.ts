import { Model, Schema, model } from "mongoose";

import { MoodPage } from "@/types";
import { reqString } from "../utils";

type MoodPageModel = Model<MoodPage>;

export const moodPageSchema = new Schema<MoodPage, MoodPageModel>({
  title: reqString,
  params: { ...reqString, unique: true },
  seasonal: Boolean,
  position: Number,
  // rows of playlists and their songs, only ever read whole: no need to describe them
  sections: Schema.Types.Mixed,
  refreshedAt: Date,
});

export const MoodPageModel = model<MoodPage, MoodPageModel>("MoodPage", moodPageSchema);
