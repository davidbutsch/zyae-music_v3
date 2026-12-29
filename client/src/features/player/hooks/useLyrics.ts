import { axios } from "@/libs/";
import { useQuery } from "@tanstack/react-query";
import { offlineLyrics, offlineReady } from "@/features/offline";

export type LyricLine = { t: number; text: string };

export type Lyrics =
  | { state: "synced"; lines: LyricLine[] }
  | { state: "plain"; text: string }
  | { state: "none" | "error" };

export const getLyrics = (trackId: string): Promise<Lyrics> =>
  axios
    .get(`/tracks/${trackId}/lyrics`)
    .then((res) => res.data.data.lyrics)
    // a downloaded track's lyrics were kept with it
    .catch(async (err) => {
      await offlineReady;
      const kept = offlineLyrics(trackId);
      if (kept) return kept;
      throw err;
    });

// The server starts the lookup as soon as the track's audio is requested, so this
// usually answers straight away. Results do not change during a session.
export const useLyrics = (trackId?: string) =>
  useQuery({
    enabled: !!trackId,
    queryKey: ["lyrics", trackId],
    queryFn: () => getLyrics(trackId!),
    staleTime: Infinity,
    refetchOnWindowFocus: false,
    retry: 1,
  });
