import { Track } from "@/features/tracks";
import { axios } from "@/libs/";
import { useQuery } from "@tanstack/react-query";

/** Tracks to add to Saved Tracks: listened to but not saved, and similar ones. */
export type SaveSuggestions = {
  listened: Track[];
  similar: Track[];
};

export const getSaveSuggestions = (): Promise<SaveSuggestions> =>
  axios.get(`/users/me/save-suggestions`).then((res) => res.data.data);

export const useSaveSuggestions = (queryOptions?: { enabled?: boolean }) =>
  useQuery({
    queryKey: ["saveSuggestions"],
    queryFn: getSaveSuggestions,
    // tracks saved from the list stay in it (ticked) until it opens again
    staleTime: Infinity,
    ...queryOptions,
  });
