import { axios, queryClient } from "@/libs/";

import { GenericCard } from "@/types";
import { useMutation } from "@tanstack/react-query";
import { useRequireAuth } from "@/features/auth/hooks";
import { useNotification } from "@/providers";

export const unsaveItem = (itemId?: string): Promise<GenericCard[]> =>
  axios.delete(`/saved/${itemId}`).then((res) => res.data.data.saved);

export const useUnsaveItem = () => {
  const { setNotification } = useNotification();
  const { requireAuth } = useRequireAuth();

  const mutation = useMutation({
    onMutate: async (itemId?: string) => {
      await queryClient.cancelQueries(["saved"]);

      const oldSaved = queryClient.getQueryData<GenericCard[]>(["saved"]);

      queryClient.setQueriesData(
        ["saved"],
        oldSaved?.filter((saved) => saved.id !== itemId)
      );

      const item = oldSaved?.find((saved) => saved.id == itemId);
      setNotification({
        // a genre is followed, not saved
        message:
          item?.type == "genre"
            ? `Unfollowed ${item.title}`
            : `Removed from saved`,
        thumbnail: item?.thumbnails[0].url,
      });

      return { oldSaved };
    },
    // a genre taken off may no longer be one the user likes
    onSuccess: () => queryClient.invalidateQueries(["likedGenres"]),
    onError: (_err, _mutationFnParameters, context) => {
      if (context?.oldSaved) {
        queryClient.setQueryData(["saved"], context.oldSaved);
      }
    },
    mutationFn: (itemId) => unsaveItem(itemId),
  });

  // signed out, it asks to log in instead
  return { ...mutation, mutate: requireAuth(mutation.mutate) };
};
