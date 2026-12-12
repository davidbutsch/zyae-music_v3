import { GenreCard } from "../types";
import { axios } from "@/libs/";
import { useQuery } from "@tanstack/react-query";

/** A genre the user likes: saved, or one they listen to. */
export type LikedGenre = GenreCard & { saved: boolean; share: number };

export const getLikedGenres = (): Promise<LikedGenre[]> =>
  axios.get(`/genres/liked`).then((res) => res.data.data.genres);

export const useLikedGenres = ({ enabled }: { enabled?: boolean } = {}) =>
  useQuery({
    enabled,
    queryKey: ["likedGenres"],
    queryFn: getLikedGenres,
  });
