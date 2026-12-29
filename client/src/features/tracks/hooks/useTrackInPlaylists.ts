import { useSyncExternalStore } from "react";
import { useQueries } from "@tanstack/react-query";

import { getPlaylist } from "@/features/playlists/api";
import type { Playlist } from "@/features/playlists/types";
import { useSaved } from "@/features/saved/api/getSaved";
import { useAppSelector } from "@/hooks";
import { queryClient } from "@/libs";
import { store } from "@/stores";
import type { GenericCard } from "@/types";
import type { User } from "@/features/auth";

// The tracks in Saved Tracks and in the user's own playlists they can add tracks to:
// what the filled checkmark means. One set for the whole app, rebuilt (when next read)
// whenever one of those playlists or the saved list changes in the cache.
//
// Every track row asks whether its track is in it. Each row used to subscribe to the saved
// list and to every one of those playlists itself, and scan them all: any change to any
// playlist (adding a track, the drawer loading them) re-rendered every row on the page,
// a dozen times over, which froze the page for a second. Now a row re-renders only when
// its own track's answer changes.

/** the user's own playlists (database ids): the ones tracks can be added to */
const editablePlaylistIds = (
  user: User | null,
  saved: GenericCard[] | undefined
) =>
  user
    ? [
        user.tracksId,
        ...(saved || [])
          .filter(
            (item) =>
              item.type === "playlist" &&
              item.id.length === 24 &&
              item.id !== user.tracksId
          )
          .map((item) => item.id),
      ]
    : [];

let savedTrackIds: Set<string> | null = null;
const listeners = new Set<() => void>();

const getSavedTrackIds = () => {
  if (!savedTrackIds) {
    const ids = new Set<string>();
    const playlists = editablePlaylistIds(
      store.getState().user,
      queryClient.getQueryData<GenericCard[]>(["saved"])
    );
    for (const id of playlists) {
      const playlist = queryClient.getQueryData<Playlist>(["playlist", id]);
      if (playlist?.userAccess?.includes("edit:tracks"))
        playlist.tracks.forEach((track) => ids.add(track.id));
    }
    savedTrackIds = ids;
  }
  return savedTrackIds;
};

const changed = () => {
  savedTrackIds = null;
  listeners.forEach((listener) => listener());
};

// set up the first time a row asks
let watching = false;
const watch = () => {
  if (watching) return;
  watching = true;

  queryClient.getQueryCache().subscribe((event) => {
    const key = event.query.queryKey[0];
    if (key !== "playlist" && key !== "saved") return;
    // only when the data itself changes: not for every fetch starting, observer
    // added, or invalidation
    if (
      event.type === "removed" ||
      (event.type === "updated" &&
        (event.action.type === "success" || event.action.type === "setState"))
    )
      changed();
  });

  let user = store.getState().user;
  store.subscribe(() => {
    const next = store.getState().user;
    if (next === user) return;
    user = next;
    changed();
  });
};

const subscribe = (listener: () => void) => {
  watch();
  listeners.add(listener);
  return () => void listeners.delete(listener);
};

/** Whether a track is in Saved Tracks or in any playlist of the user's that they can add
 * tracks to. The playlists are loaded once for the app (useSavedPlaylistsLoader). */
export const useTrackInPlaylists = (trackId?: string) =>
  useSyncExternalStore(
    subscribe,
    () => !!trackId && getSavedTrackIds().has(trackId)
  );

/**
 * Loads the playlists the checkmarks go by: the ones the "Save to playlist" drawer
 * lists, so they share its cache. Used once, in a component of its own (its updates
 * re-render only it).
 */
export const useSavedPlaylistsLoader = () => {
  const user = useAppSelector((state) => state.user);
  const { data: saved } = useSaved({
    enabled: !!user,
    staleTime: 5 * 60 * 1000,
    retry: false,
  });

  useQueries({
    queries: editablePlaylistIds(user, saved).map((id) => ({
      queryKey: ["playlist", id],
      queryFn: () => getPlaylist(id),
      staleTime: 5 * 60 * 1000,
    })),
  });
};
