import { axios, queryClient } from "@/libs/";

import { Playlist } from "@/features/playlists";
import { useMutation } from "@tanstack/react-query";
import { useRequireAuth } from "@/features/auth/hooks";
import { useNotification } from "@/providers";

export const removeFromPlaylist = (
  playlistId: string,
  trackId: string
): Promise<Playlist> =>
  axios
    .delete(`/playlists/${playlistId}/tracks/${trackId}`)
    .then((res) => res.data.data.playlist);

export const useRemoveFromPlaylist = (playlistId: string) => {
  const { setNotification } = useNotification();
  const { requireAuth } = useRequireAuth();

  const mutation = useMutation({
    onMutate: async (trackId: string) => {
      await queryClient.cancelQueries(["playlist", playlistId]);

      const oldPlaylist = queryClient.getQueryData<Playlist>([
        "playlist",
        playlistId,
      ]);

      queryClient.setQueriesData(["playlist", playlistId], {
        ...oldPlaylist,
        tracks: oldPlaylist?.tracks.filter((track) => track.id !== trackId),
      });

      setNotification({
        message: `Removed from ${oldPlaylist?.title}`,
        thumbnail: oldPlaylist?.thumbnails[0].url,
        link: `/playlist/${playlistId}`,
      });

      return { oldPlaylist };
    },
    onError: (_err, _trackId, context) => {
      if (context?.oldPlaylist) {
        queryClient.setQueryData(["playlist", playlistId], context.oldPlaylist);
      }
    },
    // the saved list shows how many tracks each playlist has
    // the server redraws the cover from the tracks: keep the new one
    onSuccess: (playlist: Playlist) => {
      const old = queryClient.getQueryData<Playlist>(["playlist", playlistId]);
      if (old && playlist?.thumbnails)
        queryClient.setQueryData(["playlist", playlistId], {
          ...old,
          thumbnails: playlist.thumbnails,
          palette: playlist.palette,
        });
    },
    onSettled: () => queryClient.invalidateQueries(["saved"]),
    mutationFn: (trackId) => removeFromPlaylist(playlistId, trackId),
  });

  // signed out, it asks to log in instead
  return { ...mutation, mutate: requireAuth(mutation.mutate) };
};
