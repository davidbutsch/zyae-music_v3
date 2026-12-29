import { MainstreamMeasure, Track } from "@/types";

// How mainstream a list of tracks is, to compare recommendations before and after a
// change (see docs/recommendations-mainstream-bias.md, §2).

/** from this many plays a track counts as a hit */
export const HIT_VIEWS = 10_000_000;
/** under this many plays a track counts as a deep cut */
export const DEEP_CUT_VIEWS = 100_000;

export const median = (values: number[]) => {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = sorted.length >> 1;
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
};

const share = (count: number, of: number) =>
  of ? Math.round((count / of) * 1000) / 1000 : null;

export const measureMainstream = (
  tracks: Track[],
  {
    knownArtists,
    youtube,
  }: {
    /** the artists the user has liked or played (see knownArtists) */
    knownArtists?: Set<string> | null;
    /** ids in YouTube's plain radio for the same track */
    youtube?: Set<string>;
  } = {}
): MainstreamMeasure => {
  const views = tracks
    .map((track) => track.views)
    .filter((v): v is number => typeof v == "number" && v > 0);

  const isNew = (track: Track) =>
    track.artists.every((artist) => !artist.id || !knownArtists?.has(artist.id));

  return {
    tracks: tracks.length,
    withViews: views.length,
    medianViews: median(views),
    hits: share(views.filter((v) => v >= HIT_VIEWS).length, views.length),
    deepCuts: share(views.filter((v) => v < DEEP_CUT_VIEWS).length, views.length),
    newArtists: knownArtists
      ? share(tracks.filter(isNew).length, tracks.length)
      : null,
    notFromYoutube: youtube
      ? share(tracks.filter((track) => !youtube.has(track.id)).length, tracks.length)
      : null,
  };
};
