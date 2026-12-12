import { useMemo } from "react";
import { useQueries } from "@tanstack/react-query";

import { getPlaylist } from "@/features/playlists/api";
import { useSaved } from "@/features/saved/api/getSaved";
import { useAppSelector } from "@/hooks";

/**
 * Whether a song is in Saved Tracks or in any playlist of the user's that they can add
 * songs to: what the filled checkmark means. The playlists are the ones the "Save to
 * playlist" drawer lists, so they share its cache and are loaded once.
 */
export const useTrackInPlaylists = (trackId?: string) => {
  const user = useAppSelector((state) => state.user);
  const { data: saved } = useSaved({
    enabled: !!user,
    staleTime: 5 * 60 * 1000,
    retry: false,
  });

  // the user's own playlists have database ids; saved YouTube playlists can't change
  const ids = user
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

  const results = useQueries({
    queries: ids.map((id) => ({
      queryKey: ["playlist", id],
      queryFn: () => getPlaylist(id),
      staleTime: 5 * 60 * 1000,
    })),
  });

  return useMemo(
    () =>
      Boolean(
        trackId &&
          results.some(
            (result) =>
              result.data?.userAccess.includes("edit:tracks") &&
              result.data.tracks.some((track) => track.id === trackId)
          )
      ),
    [results, trackId]
  );
};
