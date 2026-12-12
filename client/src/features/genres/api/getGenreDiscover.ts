import { GenericCard } from "@/types";
import { axios } from "@/libs/";
import { useQuery } from "@tanstack/react-query";

/** A genre's Discover section for the user: tuned playlists. */
export type Discover = { title: string; items: GenericCard[] };

export const getGenreDiscover = (params: string): Promise<Discover | null> =>
  axios.get(`/genres/${params}/discover`).then((res) => res.data.data.discover);

export const useGenreDiscover = (params: string, { enabled }: { enabled?: boolean } = {}) =>
  useQuery({
    enabled,
    queryKey: ["genreDiscover", params],
    queryFn: () => getGenreDiscover(params),
  });
