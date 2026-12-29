import { axios } from "@/libs/";
import { useQuery } from "@tanstack/react-query";

/** What the audio analysis heard in a track: its generic genre, top styles and moods. */
export type TrackGenres = {
  genre: string;
  styles: { genre: string; style: string }[];
  /** missing from analyses made before moods were */
  moods?: string[];
};

// the server takes at most this many at once
const MAX_IDS = 5000;

export const getTracksGenres = (
  trackIds: string[]
): Promise<Record<string, TrackGenres>> =>
  axios
    .post(`/tracks/genres`, { trackIds: trackIds.slice(0, MAX_IDS) })
    .then((res) => res.data.data.genres);

/**
 * The analyzed genres of these tracks, by track id. Tracks are analyzed once played,
 * so ones never played are missing.
 */
export const useTracksGenres = (
  key: string,
  trackIds: string[],
  { enabled = true }: { enabled?: boolean } = {}
) =>
  useQuery({
    enabled,
    queryKey: ["tracksGenres", key, trackIds.length],
    queryFn: () => getTracksGenres(trackIds),
    staleTime: 60 * 1000,
    refetchOnWindowFocus: false,
  });
