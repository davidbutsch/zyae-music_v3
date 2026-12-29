import { TasteProfile, Track } from "@/types";

// How recommendations are scored and picked. Every source of candidates gives each
// track a closeness (0-1: how near it is to what was asked for); the user's taste
// then decides between them:
//
//   score = closeness + TASTE_WEIGHT · taste − penalties   (TASTE_WEIGHT = 0.6)
//   penalties can include popularity: λ · max(0, log10(views) − pivot) (see TUNING)
//   taste = 0.6 · (how near the track is to the user's taste) + 0.4 · (how much they like its artist)

const TASTE_WEIGHT = 0.6;

/**
 * The knobs that decide how mainstream recommendations come out, kept together so each
 * can be tested on its own (see docs/recommendations-mainstream-bias.md, and
 * docs/recommendations-experiments.md for what the values are based on).
 */
export const TUNING = {
  /**
   * How fast closeness falls with a track's place in a YouTube radio:
   * 1 - rank / rankDecay. 60: the original, still used by the mixes.
   */
  rankDecay: 60,
  /** log10 of the play count from which popularity starts to cost (7: 10M plays) */
  viewsPivot: 7,
  /**
   * Track radios (and the play-next queue): a radio's order turned out to say little
   * about how close or how popular a track is (rank vs plays ρ ≈ 0.03, vs sound
   * ρ ≈ −0.09), so the decay is flatter; and popular tracks sounded less like the seed
   * (plays vs sound ρ ≈ −0.39), so popularity costs. Only radios look up play counts
   * (see playCounts), so only they pay it: elsewhere music videos would pay and audio tracks
   * would not.
   */
  radio: {
    rankDecay: 150,
    popularityCost: 0.2,
    /** at most this share of a radio is sound-alikes from the pool (see soundIndex) */
    soundShare: 0.5,
    /** sound-alikes are chosen for the sound: taste only tips the balance */
    soundTaste: 0.1,
  },
};

/** A track's closeness from its place in a YouTube radio (0: the seed). */
export const radioCloseness = (rank: number, decay = TUNING.rankDecay) =>
  Math.max(0, 1 - rank / decay);

/**
 * Where popularity starts to cost in a radio: a little under its seed's own radio's
 * median (half a power of ten), so that niche radios are held to their own scale. Never above
 * viewsPivot, so a radio of hits is not excused, nor under 100k plays.
 */
export const radioPivot = (medianViews?: number | null) =>
  medianViews
    ? Math.min(TUNING.viewsPivot, Math.max(5, Math.log10(medianViews) - 0.5))
    : TUNING.viewsPivot;

/** What a track's popularity costs it: λ · max(0, log10(views) − pivot). */
export const popularityPenalty = (
  track: Track,
  lambda: number,
  pivot = TUNING.viewsPivot
) =>
  lambda && track.views
    ? lambda * Math.max(0, Math.log10(track.views) - pivot)
    : 0;

export type ProfileIndex = {
  neighbourhood: Map<string, number>;
  artists: Map<string, number>;
  trackScores: Map<string, number>;
  /** ids of the tracks and artists taken out of the user's taste */
  removed: Set<string>;
};

export const indexProfile = (profile: TasteProfile): ProfileIndex => ({
  neighbourhood: new Map(
    profile.neighbourhood.map((entry) => [entry.track.id, entry.weight])
  ),
  artists: new Map(profile.artists.map((artist) => [artist.id, artist.weight])),
  trackScores: new Map(
    profile.trackScores.map((entry) => [entry.id, entry.score])
  ),
  removed: new Set((profile.removed || []).map((item) => item.id)),
});

/** The track, or one of its artists, was taken out of the user's taste. */
export const isRemoved = (removed: Set<string>, track: Track) =>
  removed.has(track.id) ||
  track.artists.some((artist) => artist.id && removed.has(artist.id));

/** Liked enough to count as one the user already knows (and likes). */
export const isFamiliar = (index: ProfileIndex, track: Track) =>
  (index.trackScores.get(track.id) || 0) > 0.3;

export const artistKey = (track: Track) =>
  track.artists[0]?.id || track.artists[0]?.name || track.id;

export const taste = (index: ProfileIndex, track: Track) => {
  const artistWeights = track.artists
    .map((artist) => (artist.id ? index.artists.get(artist.id) : undefined))
    .filter((weight): weight is number => weight !== undefined);
  // a disliked artist counts against the track even when another artist on it is liked
  const artist = artistWeights.length
    ? Math.min(...artistWeights) < 0
      ? Math.min(...artistWeights)
      : Math.max(...artistWeights)
    : 0;
  return 0.6 * (index.neighbourhood.get(track.id) || 0) + 0.4 * artist;
};

/** The same for a track's other versions here (its music video, a re-release). */
export const sameTrack = (track: Track) =>
  `${(track.artists[0]?.name || "").toLowerCase()}|${track.title
    .toLowerCase()
    .replace(/\s*[([].*$/, "")
    .trim()}`;

export type Candidate = { track: Track; closeness: number };

/** Collects candidates, keeping each track's highest closeness. */
export class Candidates {
  private byId = new Map<string, Candidate>();

  constructor(private exclude: Set<string> = new Set()) {}

  offer(track: Track, closeness: number) {
    if (this.exclude.has(track.id)) return;
    const known = this.byId.get(track.id);
    if (!known || known.closeness < closeness)
      this.byId.set(track.id, { track: known?.track || track, closeness });
  }

  list() {
    return [...this.byId.values()];
  }
}

export const score = (
  index: ProfileIndex,
  candidate: Candidate,
  penalties: {
    recentPlays?: Map<string, number>;
    previous?: Set<string>;
    /** λ: what popularity costs (only where play counts were looked up) */
    popularityCost?: number;
    /** log10 of the plays it costs from (default: TUNING.viewsPivot) */
    pivot?: number;
    tasteWeight?: number;
  } = {}
) => {
  const { track } = candidate;
  let penalty = 0;
  // skipped before
  if ((index.trackScores.get(track.id) || 0) < -0.2) penalty += 0.6;
  // played over and over in the last days
  if ((penalties.recentPlays?.get(track.id) || 0) >= 2) penalty += 0.3;
  // in this mix last time
  if (penalties.previous?.has(track.id)) penalty += 0.35;
  // a hit needs to be a closer match to win
  if (penalties.popularityCost)
    penalty += popularityPenalty(track, penalties.popularityCost, penalties.pivot);

  return (
    candidate.closeness +
    (penalties.tasteWeight ?? TASTE_WEIGHT) * taste(index, track) -
    penalty
  );
};

/**
 * The best `limit` tracks, by score, with no artist more than `perArtist` times and
 * at most `familiarShare` of them tracks the user already likes, so there is always
 * something new. No artist plays twice in a row where that can be avoided.
 * `limits` gives some artists (by artistKey) a different cap than `perArtist`.
 */
export const pick = (
  index: ProfileIndex,
  scored: { track: Track; score: number }[],
  {
    limit,
    perArtist,
    familiarShare,
    limits,
  }: {
    limit: number;
    perArtist: number;
    familiarShare: number;
    limits?: Map<string, number>;
  }
): Track[] => {
  const byArtist = new Map<string, number>();
  const maxFamiliar = Math.ceil(limit * familiarShare);
  let familiar = 0;
  const picked: Track[] = [];

  for (const { track } of [...scored].sort((a, b) => b.score - a.score)) {
    if (picked.length >= limit) break;
    if (isRemoved(index.removed, track)) continue;
    const artist = artistKey(track);
    if ((byArtist.get(artist) || 0) >= (limits?.get(artist) ?? perArtist)) continue;
    const known = isFamiliar(index, track);
    if (known && familiar >= maxFamiliar) continue;

    byArtist.set(artist, (byArtist.get(artist) || 0) + 1);
    if (known) familiar++;
    picked.push(track);
  }

  return spreadArtists(picked);
};

/**
 * Spreads artists out: a track right after one by the same artist swaps with the next
 * one by someone else (the pass carries on past it, so the swap is checked too).
 */
export const spreadArtists = (tracks: Track[]): Track[] => {
  const spread = [...tracks];
  for (let i = 1; i < spread.length; i++) {
    if (artistKey(spread[i]) !== artistKey(spread[i - 1])) continue;
    const swap = spread.findIndex(
      (track, j) => j > i && artistKey(track) !== artistKey(spread[i - 1])
    );
    if (swap > i) [spread[i], spread[swap]] = [spread[swap], spread[i]];
  }
  return spread;
};

/**
 * Spreads the tracks the user knows evenly through a list (picked by score, they all
 * come first): each group keeps its own order, so the best liked and the best new
 * tracks still come early. Artists are spread out again after.
 */
export const spreadFamiliar = (index: ProfileIndex, tracks: Track[]): Track[] => {
  const known = tracks.filter((track) => isFamiliar(index, track));
  const fresh = tracks.filter((track) => !isFamiliar(index, track));
  if (!known.length || !fresh.length) return tracks;

  // the k-th known track goes in the middle of the k-th of known.length equal stretches
  const merged: Track[] = [];
  const step = tracks.length / known.length;
  let k = 0;
  let f = 0;
  for (let i = 0; i < tracks.length; i++) {
    const due = k < known.length && i >= Math.floor((k + 0.5) * step);
    if ((due || f >= fresh.length) && k < known.length) merged.push(known[k++]);
    else merged.push(fresh[f++]);
  }
  return spreadArtists(merged);
};
