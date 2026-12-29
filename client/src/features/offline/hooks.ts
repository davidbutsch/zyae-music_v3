import { useSyncExternalStore } from "react";
import {
  collectionProgress,
  downloadedCollections,
  downloadedTracks,
  downloadsSize,
  downloadsVersion,
  isTrackDownloaded,
  offlineCollection,
  subscribeDownloads,
  trackStatus,
} from "./downloads";
import { isOffline, subscribeNetwork } from "./network";

/** re-renders whenever anything about downloads changes */
const useDownloadsVersion = () =>
  useSyncExternalStore(subscribeDownloads, downloadsVersion);

/** the server cannot be reached: only downloaded tracks play */
export const useOffline = () => useSyncExternalStore(subscribeNetwork, isOffline);

export const useTrackDownload = (trackId?: string) => {
  useDownloadsVersion();
  return {
    status: trackId ? trackStatus(trackId) : null,
    /** downloaded by itself, not only with an album or playlist */
    own: trackId ? isTrackDownloaded(trackId) : false,
  };
};

export const useCollectionDownload = (id?: string) => {
  useDownloadsVersion();
  if (!id || !offlineCollection(id)) return null;
  return collectionProgress(id)!;
};

export const useDownloads = () => {
  useDownloadsVersion();
  return {
    tracks: downloadedTracks(),
    collections: downloadedCollections(),
    size: downloadsSize(),
  };
};

/** a track can be played now: online, or downloaded */
export const usePlayable = (trackId: string) => {
  const offline = useOffline();
  const { status } = useTrackDownload(trackId);
  return !offline || status == "downloaded";
};
