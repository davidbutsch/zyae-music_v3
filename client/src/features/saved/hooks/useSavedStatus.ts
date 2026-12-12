import { useMemo } from "react";
import { useSaved } from "../api/getSaved";

/** Whether an item is in the user's library: loads the library once, then follows the cache. */
export const useSavedStatus = (itemId?: string) => {
  const { data: savedItems } = useSaved({
    staleTime: 5 * 60 * 1000,
    retry: false,
  });

  return useMemo(
    () => Boolean(itemId && savedItems?.some((item) => item.id == itemId)),
    [savedItems, itemId]
  );
};
