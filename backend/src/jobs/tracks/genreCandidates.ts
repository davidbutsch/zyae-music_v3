import { GenreModel, PoolSource, PoolTrackModel, TrackAnalysisModel, TrackPlaysModel } from "@/models";
import { NOT_GENRES, USABLE_ANALYSIS } from "@/shared";

import { Track } from "@/types";
import { getRadio } from "@/shared/services/recommendations/ytSources";

// The candidate pool grows from what the users like, so genres few of them like stay
// thin, and a radio in one has little to choose from. Each run, the thinnest genres get
// tracks of their own: the radios of a few of the genre page's tracks, and of the least
// played tracks the pool already has by the page's artists (the page itself is hits).

/** a genre with this many analyzed tracks in the pool needs no help */
const ENOUGH = 300;
const GENRES_PER_RUN = 6;
/** radios asked for per genre and run, of each of the two kinds of seed */
const PAGE_SEEDS = 2;
const POOL_SEEDS = 2;
/** the least played tracks the pool seeds rotate among */
const LEAST_PLAYED = 20;
/** new tracks to analyze per genre and run */
const TRACKS_PER_GENRE = 40;
const PAUSE_MS = 1000;
const DAY = 24 * 60 * 60 * 1000;

export type GenreFound = { track: Track; source: PoolSource };

/** `count` of the list, others each day. */
const rotate = <T>(list: T[], count: number) => {
  const day = Math.floor(Date.now() / DAY);
  return Array.from(
    { length: Math.min(count, list.length) },
    (_, i) => list[(day * count + i) % list.length]
  );
};

/** Tracks for the genres the pool has least of, by genre, the nearest to their seeds first. */
export const genreCandidates = async (): Promise<Map<string, GenreFound[]>> => {
  const pages = await GenreModel.find({
    title: { $nin: NOT_GENRES },
    "artists.0": { $exists: true },
  })
    .select({ title: 1, artists: 1, "tracks.results.id": 1 })
    .lean();
  const analyzed = new Set<string>(
    await TrackAnalysisModel.distinct("trackId", USABLE_ANALYSIS)
  );

  // the pool's tracks by the artists of each page (an artist on several counts by share)
  const onPages = new Map<string, Map<string, number>>();
  for (const page of pages)
    for (const { id, count } of page.artists || []) {
      if (!onPages.has(id)) onPages.set(id, new Map());
      onPages.get(id)!.set(page.title, count);
    }
  const have = new Map<string, number>();
  const poolIds = new Map<string, string[]>();
  const docs = PoolTrackModel.find({}, { id: 1, "track.artists": 1 }).lean().cursor();
  for await (const doc of docs) {
    const counts = onPages.get(doc.track.artists[0]?.id || "");
    if (!counts) continue;
    const total = [...counts.values()].reduce((sum, count) => sum + count, 0);
    for (const [title, count] of counts) {
      if (analyzed.has(doc.id)) have.set(title, (have.get(title) || 0) + count / total);
      // mostly this genre's artist: one of its tracks can lead to more of it
      if (count / total > 0.5) poolIds.set(title, [...(poolIds.get(title) || []), doc.id]);
    }
  }

  const thin = pages
    .filter((page) => (have.get(page.title) || 0) < ENOUGH)
    // some pages list no tracks (OPM): with none in the pool either, nothing to start from
    .filter((page) => page.tracks?.results?.length || poolIds.has(page.title))
    .sort((a, b) => (have.get(a.title) || 0) - (have.get(b.title) || 0))
    .slice(0, GENRES_PER_RUN);

  const found = new Map<string, GenreFound[]>();
  for (const page of thin) {
    const leastPlayed = await TrackPlaysModel.find({ id: { $in: poolIds.get(page.title) || [] } })
      .sort({ views: 1 })
      .limit(LEAST_PLAYED)
      .select({ id: 1 })
      .lean();
    const seeds = new Set([
      ...rotate((page.tracks?.results || []).map((track) => track.id), PAGE_SEEDS),
      ...rotate(leastPlayed.map((entry) => entry.id), POOL_SEEDS),
    ]);
    const tracks: GenreFound[] = [];
    for (const seed of seeds) {
      (await getRadio(seed)).tracks.forEach((track, rank) =>
        tracks.push({ track, source: { kind: "genre", id: page.title, rank } })
      );
      await new Promise((r) => setTimeout(r, PAUSE_MS));
    }
    tracks.sort((a, b) => a.source.rank! - b.source.rank!);
    if (tracks.length) found.set(page.title, tracks);
  }
  return found;
};

/** The ids to analyze: up to TRACKS_PER_GENRE of each genre, a track of each in turn. */
export const genreTurns = (
  found: Map<string, GenreFound[]>,
  wanted: (id: string) => boolean
) => {
  const lists = [...found.values()].map((tracks) =>
    [...new Set(tracks.map(({ track }) => track.id))].filter(wanted).slice(0, TRACKS_PER_GENRE)
  );
  const turns: string[] = [];
  for (let i = 0; i < TRACKS_PER_GENRE; i++)
    for (const list of lists) if (list[i]) turns.push(list[i]);
  return [...new Set(turns)];
};
