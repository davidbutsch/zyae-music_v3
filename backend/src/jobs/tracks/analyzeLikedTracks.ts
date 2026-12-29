import { PlaylistModel, TrackAnalysisModel, UserModel } from "@/models";
import {
  COMPLETE_ANALYSIS,
  RETRY_FAILED_MS,
  queueTrackAnalysis,
} from "@/shared";

import { Logger } from "@/loaders";
import {
  findAudioFile,
  getAudioFile,
} from "@/routers/tracks/services/getAudioFile";

// between downloads: a long run of them in a row looks like a bot to YouTube. Tracks
// already on disk (most liked tracks have been played) need no wait.
const PAUSE_MS = 10 * 1000;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

let running = false;
let again = false;

/**
 * Every track in a user's Saved Tracks (liked tracks) is analyzed, for the genre and
 * mood filter: those never played are downloaded (and stay cached) and analyzed, one
 * at a time. The analyses are kept in the database, apart from the audio, so the
 * audio cache can be cleared without losing them: a track analyzed is never
 * downloaded for it again.
 *
 * At start, every night, and when tracks are liked. Called while it runs, it runs
 * once more afterwards, for the tracks liked meanwhile.
 */
export const analyzeLikedTracks = async () => {
  if (running) {
    again = true;
    return;
  }
  running = true;
  try {
    do {
      again = false;
      await analyzeMissing();
    } while (again);
  } catch (err) {
    Logger.error(`job#AnalyzeLikedTracks failed: ${err}`);
  } finally {
    running = false;
  }
};

const analyzeMissing = async () => {
  const tracksIds: string[] = await UserModel.distinct("tracksId");
  const liked: string[] = await PlaylistModel.distinct("tracks.id", {
    id: { $in: tracksIds },
  });

  const [complete, failedLately] = await Promise.all([
    TrackAnalysisModel.distinct("trackId", {
      trackId: { $in: liked },
      ...COMPLETE_ANALYSIS,
    }),
    // tried again later, when the analysis itself would retry them
    TrackAnalysisModel.distinct("trackId", {
      trackId: { $in: liked },
      state: "failed",
      analyzedAt: { $gt: new Date(Date.now() - RETRY_FAILED_MS) },
    }),
  ]);
  const skip = new Set([...complete, ...failedLately]);
  const missing = liked.filter((id) => !skip.has(id));
  if (!missing.length) return;

  Logger.info(`job#AnalyzeLikedTracks: ${missing.length} tracks to analyze`);
  let analyzed = 0;
  for (const trackId of missing) {
    const local = await findAudioFile(trackId);
    try {
      const path = local || (await getAudioFile(trackId));
      await queueTrackAnalysis(trackId, path);
      analyzed++;
    } catch (err) {
      Logger.warn(`job#AnalyzeLikedTracks: ${trackId} not downloaded: ${err}`);
    }
    if (!local) await sleep(PAUSE_MS);
  }
  Logger.info(`job#AnalyzeLikedTracks: ${analyzed} of ${missing.length} done`);
};
