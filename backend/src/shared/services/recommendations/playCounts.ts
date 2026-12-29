import { Logger, ytMusic } from "@/loaders";
import { Track } from "@/types";
import { TrackPlaysModel } from "@/models";
import { parseViews } from "./ytSources";

// YouTube Music's radios give play counts only for music videos; most of a track's
// radio is tracks (MUSIC_VIDEO_TYPE_ATV), which come without one. An album page lists
// every track's plays, so one lookup covers the whole album. Lookups go one at a time
// through the single ytmusicapi process, so they are capped per call, and kept in the
// database for 30 days.

const pendingAlbums = new Set<string>();
// albums looked up lately, with when: tracks on them that matched none of its tracks
// (another recording, a renamed title) must not have it looked up on every build
const checkedAlbums = new Map<string, number>();
const RECHECK_MS = 24 * 60 * 60 * 1000;

// Albums left over are looked up in the background, one at a time with a pause, so
// that requests someone is waiting on (searches, pages) are never stuck behind a run
// of them in the ytmusicapi process.
const BACKGROUND_PAUSE_MS = 1500;
const BACKGROUND_MAX_QUEUED = 300;
const background: string[] = [];
const backgroundQueued = new Set<string>();
let backgroundRunning = false;

const queueAlbums = (albumIds: string[]) => {
  for (const id of albumIds) {
    if (backgroundQueued.has(id) || background.length >= BACKGROUND_MAX_QUEUED) continue;
    backgroundQueued.add(id);
    background.push(id);
  }
  if (backgroundRunning) return;
  backgroundRunning = true;
  (async () => {
    try {
      while (background.length) {
        const id = background.shift()!;
        backgroundQueued.delete(id);
        await fetchAlbumPlays(id);
        await new Promise((r) => setTimeout(r, BACKGROUND_PAUSE_MS));
      }
    } finally {
      backgroundRunning = false;
    }
  })();
};

const normalize = (title: string) => title.toLowerCase().replace(/\s+/g, " ").trim();

/** Looks up an album's tracks' plays and keeps them. Never throws. */
const fetchAlbumPlays = async (albumId: string) => {
  if (pendingAlbums.has(albumId)) return new Map<string, number>();
  pendingAlbums.add(albumId);
  checkedAlbums.set(albumId, Date.now());
  if (checkedAlbums.size > 20000)
    checkedAlbums.delete(checkedAlbums.keys().next().value!);
  try {
    const album = await ytMusic.getAlbum(albumId);
    const plays = new Map<string, number>();
    for (const track of album?.tracks || []) {
      const views = parseViews(track.views);
      if (!views) continue;
      // tracks (the album's audio playlist ids) and their music videos, and the title
      // for tracks listed under another id
      for (const id of [track.videoId, track.musicVideoId]) if (id) plays.set(id, views);
      if (track.title) plays.set(`${albumId}|${normalize(track.title)}`, views);
    }
    const ids = [...plays].filter(([key]) => !key.includes("|"));
    if (ids.length)
      await TrackPlaysModel.bulkWrite(
        ids.map(([id, views]) => ({
          updateOne: {
            filter: { id },
            update: { $set: { views, at: new Date() } },
            upsert: true,
          },
        })),
        { ordered: false }
      );
    return plays;
  } catch (err) {
    Logger.warn(`Album plays for ${albumId}: ${err}`);
    return new Map<string, number>();
  } finally {
    pendingAlbums.delete(albumId);
  }
};

/**
 * The tracks with their play counts filled in where they can be: from the database,
 * else from up to `maxAlbums` album pages within about `budgetMs` (in order of the tracks,
 * so put the ones that matter most first). Albums left over are looked up afterwards,
 * in the background, for next time. Tracks that already have a count keep it.
 */
export const fillPlayCounts = async (
  tracks: Track[],
  { maxAlbums = 8, budgetMs = 3000 }: { maxAlbums?: number; budgetMs?: number } = {}
): Promise<Track[]> => {
  const missing = tracks.filter((track) => !track.views);
  if (!missing.length) return tracks;

  const known = new Map<string, number>(
    (
      await TrackPlaysModel.find(
        { id: { $in: missing.map((track) => track.id) } },
        { id: 1, views: 1 }
      ).lean()
    ).map((entry) => [entry.id, entry.views])
  );

  const albums = [
    ...new Set(
      missing
        .filter((track) => !known.has(track.id) && track.album?.id)
        .map((track) => track.album!.id)
    ),
  ].filter((id) => Date.now() - (checkedAlbums.get(id) || 0) > RECHECK_MS);

  const started = Date.now();
  const fetched = new Map<string, number>();
  let i = 0;
  for (; i < albums.length && i < maxAlbums; i++) {
    if (Date.now() - started > budgetMs) break;
    for (const [key, views] of await fetchAlbumPlays(albums[i])) fetched.set(key, views);
  }
  // the rest for next time, without waiting
  queueAlbums(albums.slice(i));

  return tracks.map((track) => {
    if (track.views) return track;
    const views =
      known.get(track.id) ??
      fetched.get(track.id) ??
      (track.album
        ? fetched.get(`${track.album.id}|${normalize(track.title)}`)
        : undefined);
    return views ? { ...track, views } : track;
  });
};
