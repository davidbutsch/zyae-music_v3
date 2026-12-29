import { axios, queryClient } from "@/libs/";

import { GenericCard } from "@/types";
import { Playlist } from "@/features/playlists";
import { useMutation } from "@tanstack/react-query";
import { useRequireAuth } from "@/features/auth/hooks";
import { useNotification } from "@/providers";

export const savePlaylist = (playlistId?: string): Promise<GenericCard[]> =>
  axios
    .post(`/saved/playlists/${playlistId}`)
    .then((res) => res.data.data.saved);

/** What saving shows straight away: a playlist, or enough of one (a home radio). */
type SavablePlaylist = Pick<Playlist, "id" | "title" | "thumbnails"> & {
  author?: { name: string };
};

export const useSavePlaylist = () => {
  const { setNotification } = useNotification();
  const { requireAuth } = useRequireAuth();

  const mutation = useMutation({
    onMutate: async (playlist?: SavablePlaylist | string) => {
      await queryClient.cancelQueries(["saved"]);

      const oldSaved = queryClient.getQueryData<GenericCard[]>(["saved"]);

      if (playlist && typeof playlist !== "string") {
        queryClient.setQueriesData(
          ["saved"],
          [
            ...(oldSaved || []),
            {
              id: playlist.id,
              thumbnails: playlist.thumbnails,
              type: "playlist",
              title: playlist.title,
              sub: playlist.author?.name
                ? `Playlist • ${playlist.author.name}`
                : "Playlist",
            },
          ]
        );

        setNotification({
          message: `Added to saved`,
          thumbnail: playlist.thumbnails[0].url,
        });
      }

      return { oldSaved };
    },
    // the server's list replaces the guess
    onSuccess: (saved) => queryClient.setQueryData(["saved"], saved),
    onError: (_err, _mutationFnParameters, context) => {
      if (context?.oldSaved) {
        queryClient.setQueryData(["saved"], context.oldSaved);
      }
    },
    mutationFn: (playlist) =>
      savePlaylist(typeof playlist === "string" ? playlist : playlist?.id),
  });

  // signed out, it asks to log in instead
  return { ...mutation, mutate: requireAuth(mutation.mutate) };
};
