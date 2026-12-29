import {
  analyzeCandidatePool,
  analyzeLikedTracks,
  backfillPlaylistBanners,
  backfillPlaylistCovers,
  cleanupRadios,
  pruneVideoCache,
  repairSavedTracks,
  refreshDailyMoods,
  refreshDailyMoodsAtStart,
  refreshRecommendations,
} from "@/jobs";
import {
  refreshGenreArtists,
  refreshGenreArtistsIfStale,
  refreshSoundIndex,
  upgradeMoodCovers,
} from "@/shared";

import mongoose from "mongoose";
import { scheduleJob } from "node-schedule";

export const scheduleLoader = async () => {
  try {
    // const job = scheduleJob("*/200 * * * * *", refreshGenres);

    // every night (10:00 UTC is 4–5 am in the US)
    scheduleJob("0 10 * * *", refreshRecommendations);
    // Daily Moods from the candidate pool: after the recommendations (their profiles)
    scheduleJob("45 10 * * *", refreshDailyMoods);
    // radios nobody uses any more
    scheduleJob("0 9 * * *", cleanupRadios);
    // music videos nobody plays any more (see config.videoCache): nightly, and at start
    scheduleJob("30 9 * * *", pruneVideoCache);
    pruneVideoCache();
    // the artists on each genre's page, for genre mixes: weekly, before the mixes
    scheduleJob("0 8 * * 1", refreshGenreArtists);

    // liked tracks the genre and mood filter has nothing on: after the recommendations
    scheduleJob("0 11 * * *", analyzeLikedTracks);
    // recommendation candidates, from 30 s excerpts: after the liked tracks (both
    // download); a run is capped, and resumes where the last one stopped
    scheduleJob("0 12 * * *", analyzeCandidatePool);

    // once, when the database is up
    mongoose.connection
      .asPromise()
      .then(backfillPlaylistCovers)
      .then(backfillPlaylistBanners)
      .then(upgradeMoodCovers);
    // one after the other: both go through the one ytmusicapi process
    mongoose.connection
      .asPromise()
      // saved tracks missing their album (saved while still loading in the player)
      .then(repairSavedTracks)
      .then(refreshGenreArtistsIfStale);
    // radios' sound-alikes: made now, not at the first radio (which would go without)
    mongoose.connection
      .asPromise()
      .then(refreshSoundIndex)
      .then(refreshDailyMoodsAtStart)
      .then(analyzeLikedTracks)
      .then(analyzeCandidatePool);
  } catch (err) {
    console.log(err);
  }
};
