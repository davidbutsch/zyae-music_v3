/** How mainstream a list of tracks is (see shared/services/recommendations/mainstream). */
export type MainstreamMeasure = {
  tracks: number;
  /** how many of them have a play count (the rest are left out of the play figures) */
  withViews: number;
  medianViews: number | null;
  /** share of the tracks with a play count that have 10M (HIT_VIEWS) or more */
  hits: number | null;
  /** share of the tracks with a play count under 100k (DEEP_CUT_VIEWS) */
  deepCuts: number | null;
  /** share of the tracks by artists the user has not liked or played (signed out: null) */
  newArtists: number | null;
  /** share of the tracks that are not in YouTube's radio for the same track */
  notFromYoutube?: number | null;
};
