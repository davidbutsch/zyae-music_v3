/** One of the 400 Discogs styles, e.g. "Hip Hop---Trap": genre "Hip Hop", style "Trap". */
export type StyleScore = {
  label: string;
  genre: string;
  style: string;
  /** the style's sigmoid activation (0-1), averaged over the track: styles are not exclusive */
  score: number;
};

/** One of the 56 MTG-Jamendo moods and themes, e.g. "dark" or "party". */
export type MoodScore = {
  mood: string;
  /** its sigmoid activation (0-1), averaged over the track: moods are not exclusive */
  score: number;
};

/**
 * What Discogs-EffNet heard in a track's audio, worked out once after its first download.
 * A failed analysis is kept too (with its error), so it is not retried on every play.
 */
export type TrackAnalysis = {
  trackId: string;
  state: "done" | "failed";
  /** ANALYSIS_VERSION when made: missing from the first ones */
  version?: number;
  model: string;
  /** the mean of the track's T x 1280 embeddings: 1280 numbers */
  embedding: number[];
  /** T, the number of ~2 s windows the mean is over */
  patches: number;
  /** the top parent genre ("Hip Hop"): the genre of its best scoring style */
  genre: string | null;
  /** the 10 best scoring styles (3 before version 2): see strongStyles */
  topStyles: StyleScore[];
  /** the 10 best scoring moods, of the mtg_jamendo_moodtheme head (3 before version 2): see strongMoods */
  topMoods: MoodScore[];
  /** the audio analyzed, capped at 10 minutes */
  seconds: number;
  /**
   * made from a 30 s excerpt (a recommendation candidate never played): its embedding
   * is ~0.97 cosine to the whole track's; redone from the whole track once played
   */
  excerpt?: boolean;
  error?: string;
  analyzedAt: Date;
};
