import { axios, queryClient } from "@/libs/";

import { AxiosError } from "axios";
import { Playlist } from "@/features/playlists";
import { Track } from "@/features/tracks";
import { useMutation } from "@tanstack/react-query";
import { useRequireAuth } from "@/features/auth/hooks";
import { AppNotification, useNotification } from "@/providers";

export const addToPlaylist = (
  playlistId: string,
  track: string | Track
): Promise<Playlist> =>
  axios
    .post(`/playlists/${playlistId}/tracks`, { track })
    .then((res) => res.data.data.playlist);

export const useAddToPlaylist = (
  playlistId: string,
  // a button for the "Added to" notification
  action?: AppNotification["action"]
) => {
  const { setNotification } = useNotification();
  const { requireAuth } = useRequireAuth();

  const mutation = useMutation({
    onMutate: async (track: string | Track) => {
      await queryClient.cancelQueries(["playlist", playlistId]);

      const oldPlaylist = queryClient.getQueryData<Playlist>([
        "playlist",
        playlistId,
      ]);

      if (typeof track !== "string" && Boolean(oldPlaylist)) {
        queryClient.setQueriesData(["playlist", playlistId], {
          ...oldPlaylist,
          tracks: [track, ...(oldPlaylist?.tracks || [])],
        });

        setNotification({
          message: `Added to ${oldPlaylist?.title}`,
          thumbnail: oldPlaylist?.thumbnails[0].url,
          action,
          link: `/playlist/${playlistId}`,
        });
      }

      return { oldPlaylist };
    },
    onError: (_err: AxiosError, _mutationFnParameters) => {
      setNotification({
        message: `Unable to update playlist: ${_err.message}`,
        icon: "fi-rr-exclamation",
      });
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
    mutationFn: (track) => addToPlaylist(playlistId, track),
  });

  // signed out, it asks to log in instead
  return { ...mutation, mutate: requireAuth(mutation.mutate) };
};
