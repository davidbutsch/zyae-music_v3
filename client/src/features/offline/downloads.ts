import type { Album } from "@/features/albums";
import type { Playlist } from "@/features/playlists";
import type { Track } from "@/features/tracks";
import { env } from "@/config";
import {
  OfflineCollection,
  OfflineSource,
  OfflineTrack,
  getAll,
  getAudio,
  put,
  putAudio,
  remove,
} from "./db";
import { isNetworkError, isOffline, setOffline, subscribeNetwork } from "./network";

// Downloading tracks for offline use. What is wanted is written down first (a track's
// record, an album's or playlist's record); the audio follows, a couple of tracks at a
// time. Whatever is still missing is picked up again when the app opens, comes back
// to the foreground or back online: iOS does not let a web app download in the
// background, so a long playlist may take a few visits.
//
// A track is kept while anything wants it: itself, or any album or playlist it is in.

const AT_ONCE = 2;
/** tries for one track, a few seconds apart (the server may still be fetching it) */
const TRIES = 3;
const ARTWORK_CACHE = "zm-artwork";

export type DownloadStatus = "downloaded" | "downloading" | "queued" | "failed";

const tracks = new Map<string, OfflineTrack>();
const collections = new Map<string, OfflineCollection>();
const status = new Map<string, "downloading" | "queued" | "failed">();
const aborts = new Map<string, AbortController>();
const queue: string[] = [];
let running = 0;

// --- telling the page ---

let version = 0;
const listeners = new Set<() => void>();
const changed = () => {
  version++;
  listeners.forEach((listener) => listener());
};
export const subscribeDownloads = (listener: () => void) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};
export const downloadsVersion = () => version;

// --- reading ---

export const trackStatus = (trackId: string): DownloadStatus | null =>
  tracks.get(trackId)?.hasAudio ? "downloaded" : status.get(trackId) || null;

/** a track that can play offline (known once offlineReady has settled) */
export const isDownloaded = (trackId: string) => !!tracks.get(trackId)?.hasAudio;

/** the track itself was downloaded (not only as part of an album or playlist) */
export const isTrackDownloaded = (trackId: string) =>
  !!tracks.get(trackId)?.sources.includes("track");

export const offlineCollection = (id: string) => collections.get(id);

export const collectionProgress = (id: string) => {
  const collection = collections.get(id);
  if (!collection) return null;
  const done = collection.trackIds.filter(isDownloaded).length;
  const failed = collection.trackIds.filter(
    (trackId) => status.get(trackId) == "failed"
  ).length;
  return { done, failed, total: collection.trackIds.length };
};

/** the downloaded tracks, newest first */
export const downloadedTracks = () =>
  [...tracks.values()]
    .filter((record) => record.hasAudio)
    .sort((a, b) => (b.downloadedAt || 0) - (a.downloadedAt || 0))
    .map((record) => record.track);

/** the downloaded albums and playlists, newest first */
export const downloadedCollections = () =>
  [...collections.values()].sort((a, b) => b.addedAt - a.addedAt);

/** bytes taken by downloaded tracks */
export const downloadsSize = () =>
  [...tracks.values()].reduce((total, record) => total + (record.size || 0), 0);

export const offlineLyrics = (trackId: string) => tracks.get(trackId)?.lyrics;

/** a URL the audio element can play the downloaded track from (revoke it when done) */
export const offlineAudioUrl = async (trackId: string) => {
  await offlineReady;
  if (!isDownloaded(trackId)) return null;
  const blob = await getAudio(trackId).catch(() => undefined);
  return blob ? URL.createObjectURL(blob) : null;
};

// --- downloading ---

const keepArtwork = async (urls: string[]) => {
  if (!("caches" in window)) return;
  try {
    const cache = await caches.open(ARTWORK_CACHE);
    for (const url of new Set(urls)) {
      if (!url || (await cache.match(url, { ignoreVary: true }))) continue;
      const response = await fetch(url, { mode: "cors" }).catch(() =>
        fetch(url, { mode: "no-cors" })
      );
      if (response.ok || response.type == "opaque") await cache.put(url, response);
    }
  } catch {
    // artwork is a nicety: the track still plays without it
  }
};

const dropArtwork = async (urls: string[]) => {
  if (!("caches" in window)) return;
  const inUse = new Set([
    ...[...tracks.values()].flatMap((record) =>
      record.track.thumbnails.map((thumbnail) => thumbnail.url)
    ),
    ...[...collections.values()].flatMap((collection) =>
      collection.thumbnails.map((thumbnail) => thumbnail.url)
    ),
  ]);
  const cache = await caches.open(ARTWORK_CACHE).catch(() => null);
  for (const url of urls) if (!inUse.has(url)) await cache?.delete(url);
};

const fetchLyrics = (trackId: string) =>
  fetch(`${env.API_URL}/tracks/${trackId}/lyrics`, { credentials: "include" })
    .then((res) => (res.ok ? res.json() : null))
    .then((body) => body?.data?.lyrics)
    .catch(() => undefined);

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

const download = async (trackId: string) => {
  const controller = new AbortController();
  aborts.set(trackId, controller);
  status.set(trackId, "downloading");
  changed();

  try {
    let blob: Blob | null = null;
    for (let attempt = 1; !blob; attempt++) {
      try {
        const res = await fetch(`${env.API_URL}/tracks/${trackId}/media`, {
          credentials: "include",
          signal: controller.signal,
        });
        if (!res.ok) throw new Error(`status ${res.status}`);
        blob = await res.blob();
      } catch (err) {
        if (controller.signal.aborted || attempt >= TRIES) throw err;
        if (isNetworkError(err) && isOffline()) throw err;
        await wait(2000 * attempt);
      }
    }

    const record = tracks.get(trackId);
    // taken off while it downloaded
    if (!record || controller.signal.aborted) return;

    await putAudio(trackId, blob);
    const lyrics = await fetchLyrics(trackId);
    Object.assign(record, {
      hasAudio: true,
      size: blob.size,
      downloadedAt: Date.now(),
      ...(lyrics && { lyrics }),
    });
    await put("tracks", record);
    status.delete(trackId);
    await keepArtwork(record.track.thumbnails.map((thumbnail) => thumbnail.url));
  } catch (err) {
    if (controller.signal.aborted) status.delete(trackId);
    else {
      status.set(trackId, "failed");
      if (isNetworkError(err)) setOffline(true);
    }
  } finally {
    aborts.delete(trackId);
    changed();
  }
};

const pump = () => {
  while (running < AT_ONCE && queue.length && !isOffline()) {
    const trackId = queue.shift()!;
    if (!tracks.has(trackId) || isDownloaded(trackId)) continue;
    running++;
    download(trackId).finally(() => {
      running--;
      pump();
    });
  }
};

const enqueue = (trackId: string) => {
  const current = status.get(trackId);
  if (isDownloaded(trackId) || current == "queued" || current == "downloading")
    return;
  status.set(trackId, "queued");
  queue.push(trackId);
};

/** queues whatever is wanted but not downloaded yet (failed ones too) */
export const resume = () => {
  if (isOffline()) return;
  for (const record of tracks.values()) if (!record.hasAudio) enqueue(record.id);
  changed();
  pump();
};

subscribeNetwork(() => {
  if (!isOffline()) resume();
});
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState == "visible") resume();
});

// --- adding and taking off ---

/** asks the browser not to clear the downloads when the device runs low on space */
const persist = () => navigator.storage?.persist?.().catch(() => {});

/** wants the track for this source; queues its download if it needs one */
const want = async (track: Track, source: OfflineSource) => {
  const record: OfflineTrack = tracks.get(track.id) || {
    id: track.id,
    track,
    sources: [],
    hasAudio: false,
  };
  if (!record.sources.includes(source)) record.sources.push(source);
  // the latest details
  record.track = track;
  tracks.set(track.id, record);
  await put("tracks", record);
  enqueue(track.id);
};

/** stops wanting the track for this source; with nothing left wanting it, it goes */
const unwant = async (trackId: string, source: OfflineSource) => {
  const record = tracks.get(trackId);
  if (!record) return;
  record.sources = record.sources.filter((kept) => kept != source);
  if (record.sources.length) return put("tracks", record);

  tracks.delete(trackId);
  status.delete(trackId);
  aborts.get(trackId)?.abort();
  const index = queue.indexOf(trackId);
  if (index >= 0) queue.splice(index, 1);
  await Promise.all([remove("tracks", trackId), remove("audio", trackId)]);
  await dropArtwork(record.track.thumbnails.map((thumbnail) => thumbnail.url));
};

export const downloadTrackOffline = async (track: Track) => {
  await offlineReady;
  persist();
  await want(track, "track");
  changed();
  pump();
};

export const removeTrackDownload = async (trackId: string) => {
  await offlineReady;
  await unwant(trackId, "track");
  changed();
};

const describe = (
  item: Album | Playlist,
  type: OfflineCollection["type"]
): Omit<OfflineCollection, "addedAt"> => ({
  id: item.id,
  type,
  title: item.title,
  sub:
    type == "album"
      ? `${(item as Album).type} • ${(item as Album).artists
          .map((artist) => artist.name)
          .join(", ")}`
      : `Playlist • ${(item as Playlist).author?.name || ""}`,
  thumbnails: item.thumbnails,
  trackIds: item.tracks.map((track) => track.id),
  data: item,
});

/**
 * Keeps the album's or playlist's record up to date with its page (a playlist gains
 * and loses tracks): new tracks are downloaded, tracks taken out of it are let go.
 */
const store = async (item: Album | Playlist, type: OfflineCollection["type"]) => {
  const old = collections.get(item.id);
  const collection: OfflineCollection = {
    ...describe(item, type),
    addedAt: old?.addedAt || Date.now(),
  };
  collections.set(item.id, collection);
  await put("collections", collection);

  // tracks YouTube Music no longer plays are left out
  for (const track of item.tracks)
    if (track.isAvailable !== false) await want(track, item.id);
  for (const trackId of old?.trackIds || [])
    if (!collection.trackIds.includes(trackId)) await unwant(trackId, item.id);
  await keepArtwork(item.thumbnails.map((thumbnail) => thumbnail.url));
};

export const downloadCollection = async (
  item: Album | Playlist,
  type: OfflineCollection["type"]
) => {
  await offlineReady;
  persist();
  await store(item, type);
  changed();
  pump();
};

/** a downloaded album or playlist, loaded again online: brings its download up to date */
export const syncCollection = async (
  item: Album | Playlist,
  type: OfflineCollection["type"]
) => {
  await offlineReady;
  const old = collections.get(item.id);
  if (!old) return;
  const same =
    old.trackIds.length == item.tracks.length &&
    old.trackIds.every((id, i) => id == item.tracks[i].id) &&
    old.title == item.title &&
    old.thumbnails[0]?.url == item.thumbnails[0]?.url;
  if (same) return;
  await store(item, type);
  changed();
  pump();
};

export const removeCollectionDownload = async (id: string) => {
  await offlineReady;
  const collection = collections.get(id);
  if (!collection) return;
  collections.delete(id);
  await remove("collections", id);
  for (const trackId of collection.trackIds) await unwant(trackId, id);
  await dropArtwork(collection.thumbnails.map((thumbnail) => thumbnail.url));
  changed();
};

// --- loading what is on the device ---

export const offlineReady: Promise<void> = (async () => {
  try {
    const [savedTracks, savedCollections] = await Promise.all([
      getAll<OfflineTrack>("tracks"),
      getAll<OfflineCollection>("collections"),
    ]);
    savedTracks.forEach((record) => tracks.set(record.id, record));
    savedCollections.forEach((record) => collections.set(record.id, record));
    changed();
    resume();
  } catch (err) {
    // no IndexedDB (a private window): nothing can be downloaded
    console.log(err);
  }
})();
