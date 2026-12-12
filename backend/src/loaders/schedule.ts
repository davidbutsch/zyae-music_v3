import {
  backfillPlaylistCovers,
  cleanupRadios,
  refreshRecommendations,
} from "@/jobs";
import {
  refreshGenreArtists,
  refreshGenreArtistsIfStale,
} from "@/shared";

import mongoose from "mongoose";
import { scheduleJob } from "node-schedule";

export const scheduleLoader = async () => {
  try {
    // const job = scheduleJob("*/200 * * * * *", refreshGenres);

    // every night (10:00 UTC is 4–5 am in the US)
    scheduleJob("0 10 * * *", refreshRecommendations);
    // radios nobody uses any more
    scheduleJob("0 9 * * *", cleanupRadios);
    // the artists on each genre's page, for genre mixes: weekly, before the mixes
    scheduleJob("0 8 * * 1", refreshGenreArtists);
    // the moods' pages and a sample of their playlists, for mood mixes: weekly, after
    // switched off for now (to be reworked)
    // scheduleJob("30 8 * * 1", refreshMoodCatalog);

    // once, when the database is up
    mongoose.connection.asPromise().then(backfillPlaylistCovers);
    // one after the other: both go through the one ytmusicapi process
    mongoose.connection.asPromise().then(refreshGenreArtistsIfStale);
  } catch (err) {
    console.log(err);
  }
};
