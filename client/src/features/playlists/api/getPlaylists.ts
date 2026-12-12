import { Playlist } from "@/features/playlists";
import { axios } from "@/libs/";
import { useQuery } from "@tanstack/react-query";
import { isNetworkError, offlineCollection, offlineReady } from "@/features/offline";

type getPlaylistOptions = {
  enabled?: boolean;
};

export const getPlaylist = (playlistId: string): Promise<Playlist> =>
  axios
    .get(`/playlists/${playlistId}`)
    .then((res) => res.data.data.playlist)
    // offline: the downloaded copy, if it was downloaded
    .catch(async (err) => {
      await offlineReady;
      const offline = isNetworkError(err) && offlineCollection(playlistId);
      if (offline) return offline.data as Playlist;
      throw err;
    });

export const usePlaylist = (
  playlistId: string,
  { enabled }: getPlaylistOptions = {}
) => {
  return useQuery({
    enabled,
    queryKey: ["playlist", playlistId],
    // a page that fails is left (see useLeaveOnError): try once more, not three times
    retry: 1,
    queryFn: async () => {
      return getPlaylist(playlistId);
    },
  });
};
