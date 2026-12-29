import { axios, queryClient } from "@/libs/";

import { Playlist } from "@/features/playlists";
import { useMutation } from "@tanstack/react-query";
import { useNotification } from "@/providers";

type Move = { trackId: string; from: number; to: number };

export const moveInPlaylist = (
  playlistId: string,
  move: Move,
): Promise<Playlist> =>
  axios
    .patch(`/playlists/${playlistId}/tracks/order`, move)
    .then((res) => res.data.data.playlist);

/**
 * Moves a track of the playlist to another place. The page shows the new order at
 * once; if the server refuses, the old order comes back.
 */
export const useMoveInPlaylist = (playlistId: string) => {
  const { setNotification } = useNotification();

  return useMutation({
    onMutate: async ({ from, to }: Move) => {
      await queryClient.cancelQueries(["playlist", playlistId]);
      const oldPlaylist = queryClient.getQueryData<Playlist>([
        "playlist",
        playlistId,
      ]);
      if (oldPlaylist) {
        const tracks = [...oldPlaylist.tracks];
        const [track] = tracks.splice(from, 1);
        tracks.splice(to, 0, track);
        queryClient.setQueryData(["playlist", playlistId], {
          ...oldPlaylist,
          tracks,
        });
      }
      return { oldPlaylist };
    },
    onError: (_err, _move, context) => {
      if (context?.oldPlaylist)
        queryClient.setQueryData(["playlist", playlistId], context.oldPlaylist);
      setNotification({ message: "Couldn't move that track" });
    },
    // the server redraws the cover from the first tracks: keep the new one
    onSuccess: (playlist: Playlist) => {
      const old = queryClient.getQueryData<Playlist>(["playlist", playlistId]);
      if (old && playlist?.thumbnails)
        queryClient.setQueryData(["playlist", playlistId], {
          ...old,
          thumbnails: playlist.thumbnails,
          palette: playlist.palette,
        });
    },
    mutationFn: (move) => moveInPlaylist(playlistId, move),
  });
};
