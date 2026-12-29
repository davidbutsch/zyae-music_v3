import { axios, queryClient } from "@/libs/";

import { GenericCard } from "@/types";
import { GenreCard } from "@/features/genres";
import { useMutation } from "@tanstack/react-query";
import { useRequireAuth } from "@/features/auth/hooks";
import { useNotification } from "@/providers";

export const saveGenre = (params: string): Promise<GenericCard[]> =>
  axios.post(`/saved/genres/${params}`).then((res) => res.data.data.saved);

export const useSaveGenre = () => {
  const { setNotification } = useNotification();
  const { requireAuth } = useRequireAuth();

  const mutation = useMutation({
    onMutate: async (genre: GenreCard) => {
      await queryClient.cancelQueries(["saved"]);

      const oldSaved = queryClient.getQueryData<GenericCard[]>(["saved"]);

      queryClient.setQueriesData(
        ["saved"],
        [
          ...(oldSaved || []),
          {
            id: genre.params,
            thumbnails: genre.thumbnails,
            type: "genre",
            title: genre.title,
            sub: "Genre",
          },
        ]
      );

      setNotification({
        message: `Following ${genre.title}`,
        thumbnail: genre.thumbnails[0].url,
      });

      return { oldSaved };
    },
    // the server's list replaces the guess; the liked genres change with it
    onSuccess: (saved) => {
      queryClient.setQueryData(["saved"], saved);
      queryClient.invalidateQueries(["likedGenres"]);
    },
    onError: (_err, _genre, context) => {
      if (context?.oldSaved) {
        queryClient.setQueryData(["saved"], context.oldSaved);
      }
    },
    mutationFn: (genre) => saveGenre(genre.params),
  });

  // signed out, it asks to log in instead
  return { ...mutation, mutate: requireAuth(mutation.mutate) };
};
