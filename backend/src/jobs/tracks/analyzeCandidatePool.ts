import {
  PlaylistModel,
  PoolSource,
  PoolTrackModel,
  TrackAnalysisModel,
  UserModel,
} from "@/models";
import {
  RETRY_FAILED_MS,
  USABLE_ANALYSIS,
  queueTrackAnalysis,
} from "@/shared";
import { getAudioExcerpt } from "@/routers/tracks/services/getAudioExcerpt";
import { genreCandidates, genreTurns } from "./genreCandidates";
import { getRadio } from "@/shared/services/recommendations/ytSources";

import { Logger } from "@/loaders";
import { Track } from "@/types";
import fs from "fs";

// The candidate pool: tracks recommendations are made from (the radios and mixes, and
// the radio of every liked track), each analyzed from a 30 s excerpt before it is ever
// played, so recommendations can be compared by how they sound (see
// docs/recommendations-experiments.md). The pool and its analyses are kept; the
// excerpts are deleted once analyzed.

// between downloads: a long fast run of them looks like a bot to YouTube, and a
// flagged server can't play anything (6 s drew bot checks on long runs)
const PAUSE_MS = 12 * 1000;
// after YouTube asks to "confirm you're not a bot", the run rests this long: playback
// downloads from the same address, and must not be the next to be refused
const BOT_CHECK_REST_MS = 60 * 60 * 1000;
// this many bot checks in one run end it (resumed next run)
const MAX_BOT_CHECKS = 3;
// between the radios of the liked tracks, which go through the one ytmusicapi process
const RADIO_PAUSE_MS = 1000;
// a run stops after this many tracks (resumed next run: done tracks are skipped)
const MAX_PER_RUN = 4000;
// this many failed downloads in a row means YouTube is refusing: the run stops
const MAX_FAILURES_IN_A_ROW = 5;
// a track whose excerpt could not be had waits this long before another try
const RETRY_DOWNLOAD_MS = 7 * 24 * 60 * 60 * 1000;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** YouTube refused the download as a likely bot (not the track's fault). */
const isBotCheck = (err: unknown) =>
  /confirm you.re not a bot/i.test(String((err as any)?.message || err));

// one in this many is for the genres the pool has least of (see genreCandidates): a
// share of every run, however early it ends
const GENRE_TURN = 3;

let running = false;

type Found = { track: Track; source: PoolSource };

/** Tracks in the radios and mixes now on the home pages. */
const playlistCandidates = async (): Promise<Found[]> => {
  const playlists = await PlaylistModel.find(
    {
      $or: [
        { radio: { $exists: true } },
        { "cover.kind": { $in: ["mix", "discover"] } },
      ],
    },
    { id: 1, tracks: 1 }
  ).lean();
  return playlists.flatMap((playlist) =>
    playlist.tracks.map((track, rank) => ({
      track,
      source: { kind: "playlist" as const, id: playlist.id, rank },
    }))
  );
};

/** YouTube's radio of every liked track (any user's), the seed left out. */
const likedRadioCandidates = async (liked: string[]): Promise<Found[]> => {
  const found: Found[] = [];
  for (const seed of liked) {
    const { tracks } = await getRadio(seed);
    tracks.forEach((track, rank) => {
      if (track.id != seed)
        found.push({ track, source: { kind: "likedRadio", id: seed, rank } });
    });
    await sleep(RADIO_PAUSE_MS);
  }
  return found;
};

const addToPool = async (found: Found[]) => {
  for (let i = 0; i < found.length; i += 500)
    await PoolTrackModel.bulkWrite(
      found.slice(i, i + 500).map(({ track, source }) => ({
        updateOne: {
          filter: { id: track.id },
          update: {
            $setOnInsert: { id: track.id, track, addedAt: new Date() },
            $addToSet: { sources: source },
          },
          upsert: true,
        },
      })),
      { ordered: false }
    );
};

/**
 * Collects the candidates, then analyzes excerpts of those with no analysis yet: the
 * tracks in the radios and mixes first, then the liked tracks' radios by their place in
 * them, a little of every radio before the rest of any (so the pool is broad early).
 * Every third is a track for one of the genres the pool has least of.
 * At start and every night; called while it runs, it does nothing.
 */
export const analyzeCandidatePool = async () => {
  if (running) return;
  running = true;
  try {
    const tracksIds: string[] = await UserModel.distinct("tracksId");
    const liked: string[] = await PlaylistModel.distinct("tracks.id", {
      id: { $in: tracksIds },
    });
    const likedSet = new Set(liked);

    const fromPlaylists = await playlistCandidates();
    await addToPool(fromPlaylists);
    const fromRadios = await likedRadioCandidates(liked);
    await addToPool(fromRadios);
    const byGenre = await genreCandidates();
    const fromGenres = [...byGenre.values()].flat();
    await addToPool(fromGenres);

    // the order: playlists first, then by radio rank (so across radios)
    const priority = new Map<string, number>();
    for (const { track } of fromPlaylists) priority.set(track.id, -1);
    for (const { track, source } of fromRadios)
      priority.set(
        track.id,
        Math.min(priority.get(track.id) ?? Infinity, source.rank ?? 99)
      );

    const ids = [
      ...new Set([...priority.keys(), ...fromGenres.map(({ track }) => track.id)]),
    ].filter((id) => !likedSet.has(id));
    const [usable, failedLately, unavailable] = await Promise.all([
      TrackAnalysisModel.distinct("trackId", { trackId: { $in: ids }, ...USABLE_ANALYSIS }),
      TrackAnalysisModel.distinct("trackId", {
        trackId: { $in: ids },
        state: "failed",
        analyzedAt: { $gt: new Date(Date.now() - RETRY_FAILED_MS) },
      }),
      PoolTrackModel.distinct("id", {
        id: { $in: ids },
        failedAt: { $gt: new Date(Date.now() - RETRY_DOWNLOAD_MS) },
      }),
    ]);
    const skip = new Set([...usable, ...failedLately, ...unavailable]);
    const forGenres = genreTurns(byGenre, (id) => !skip.has(id) && !likedSet.has(id));
    const inGenres = new Set(forGenres);
    const rest = ids
      .filter((id) => !skip.has(id) && !inGenres.has(id) && priority.has(id))
      .sort((a, b) => priority.get(a)! - priority.get(b)!);
    const todo: string[] = [];
    while (todo.length < MAX_PER_RUN && (rest.length || forGenres.length))
      todo.push(
        (todo.length % GENRE_TURN == GENRE_TURN - 1 && forGenres.shift()) ||
          rest.shift() ||
          forGenres.shift()!
      );

    const tracks = new Map(
      [...fromPlaylists, ...fromRadios, ...fromGenres].map(({ track }) => [track.id, track])
    );
    Logger.info(
      `job#AnalyzeCandidatePool: ${ids.length} candidates, ${usable.length} analyzed, ` +
        `${todo.length} to analyze this run, ${inGenres.size} of them for ` +
        `${[...byGenre.keys()].join(", ") || "no genre"}`
    );

    let analyzed = 0;
    let failuresInARow = 0;
    let botChecks = 0;
    const started = Date.now();
    for (const id of todo) {
      let path: string | null = null;
      try {
        path = await getAudioExcerpt(id, tracks.get(id)?.duration);
        failuresInARow = 0;
        await queueTrackAnalysis(id, path, { excerpt: true });
        analyzed++;
      } catch (err) {
        Logger.warn(`job#AnalyzeCandidatePool: ${id} not downloaded: ${err}`);
        if (isBotCheck(err)) {
          // not marked as failed: the track is tried again next run
          if (++botChecks >= MAX_BOT_CHECKS) {
            Logger.error(
              `job#AnalyzeCandidatePool: ${botChecks} bot checks this run, stopping`
            );
            break;
          }
          Logger.warn(
            `job#AnalyzeCandidatePool: bot check, resting ${BOT_CHECK_REST_MS / 60000} min`
          );
          await sleep(BOT_CHECK_REST_MS);
          continue;
        }
        await PoolTrackModel.updateOne({ id }, { failedAt: new Date() });
        if (++failuresInARow >= MAX_FAILURES_IN_A_ROW) {
          Logger.error(
            `job#AnalyzeCandidatePool: ${failuresInARow} downloads failed in a row, stopping`
          );
          break;
        }
      } finally {
        if (path) await fs.promises.rm(path, { force: true });
      }
      if (analyzed && analyzed % 50 == 0)
        Logger.info(
          `job#AnalyzeCandidatePool: ${analyzed} of ${todo.length} in ` +
            `${Math.round((Date.now() - started) / 60000)} min`
        );
      await sleep(PAUSE_MS);
    }
    Logger.info(`job#AnalyzeCandidatePool: done, ${analyzed} of ${todo.length} analyzed`);
  } catch (err) {
    Logger.error(`job#AnalyzeCandidatePool failed: ${err}`);
  } finally {
    running = false;
  }
};
