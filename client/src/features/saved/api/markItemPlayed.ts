import { axios, queryClient } from "@/libs/";

import { GenericCard } from "@/types";

/**
 * Records that a saved item was played, for sorting by recently played. Anything
 * that is not saved is ignored (by the server too). Only bookkeeping: errors are dropped.
 */
export const markItemPlayed = (itemId: string) => {
  const saved = queryClient.getQueryData<GenericCard[]>(["saved"]);

  // saved list loaded and the item is not in it: nothing to record
  if (saved && !saved.some((item) => item.id == itemId)) return;

  if (saved)
    queryClient.setQueryData<GenericCard[]>(
      ["saved"],
      saved.map((item) =>
        item.id == itemId
          ? { ...item, lastPlayedAt: new Date().toISOString() }
          : item
      )
    );

  axios.post(`/saved/${itemId}/played`).catch(() => {});
};
