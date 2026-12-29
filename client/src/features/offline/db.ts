import type { Album } from "@/features/albums";
import type { Lyrics } from "@/features/player/hooks/useLyrics";
import type { Playlist } from "@/features/playlists";
import type { Track } from "@/features/tracks";
import type { Thumbnail } from "@/types";

// Downloads live in IndexedDB on this device: a track's audio (a Blob, which the
// browser keeps on disk), what is known about it, and the albums and playlists
// downloaded whole.

/** why a track is on the device: downloaded by itself ("track"), or with these albums and playlists (their ids) */
export type OfflineSource = "track" | string;

export type OfflineTrack = {
  id: string;
  track: Track;
  sources: OfflineSource[];
  /** its audio is on the device (until then it is waiting to be downloaded) */
  hasAudio: boolean;
  /** bytes */
  size?: number;
  downloadedAt?: number;
  lyrics?: Lyrics;
};

export type OfflineCollection = {
  id: string;
  type: "album" | "playlist";
  title: string;
  sub: string;
  thumbnails: Thumbnail[];
  /** in order, as on its page */
  trackIds: string[];
  /** its page, as last loaded: shown when offline */
  data: Album | Playlist;
  addedAt: number;
};

const DB_NAME = "zyae-offline";
const VERSION = 1;
type StoreName = "audio" | "tracks" | "collections";

let opening: Promise<IDBDatabase> | null = null;

const open = () =>
  (opening ||= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DB_NAME, VERSION);
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains("audio")) db.createObjectStore("audio");
      if (!db.objectStoreNames.contains("tracks"))
        db.createObjectStore("tracks", { keyPath: "id" });
      if (!db.objectStoreNames.contains("collections"))
        db.createObjectStore("collections", { keyPath: "id" });
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => {
      opening = null;
      reject(request.error);
    };
  }));

const done = <T>(request: IDBRequest<T>) =>
  new Promise<T>((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });

const store = async (name: StoreName, mode: IDBTransactionMode) =>
  (await open()).transaction(name, mode).objectStore(name);

export const getAll = async <T>(name: "tracks" | "collections") =>
  done((await store(name, "readonly")).getAll()) as Promise<T[]>;

export const put = async (
  name: "tracks" | "collections",
  value: OfflineTrack | OfflineCollection
) => {
  await done((await store(name, "readwrite")).put(value));
};

export const remove = async (name: StoreName, key: string) => {
  await done((await store(name, "readwrite")).delete(key));
};

export const getAudio = async (trackId: string) =>
  done((await store("audio", "readonly")).get(trackId)) as Promise<
    Blob | undefined
  >;

export const putAudio = async (trackId: string, blob: Blob) => {
  await done((await store("audio", "readwrite")).put(blob, trackId));
};
