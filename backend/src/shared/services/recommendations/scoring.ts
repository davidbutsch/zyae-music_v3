import { TasteProfile, Track } from "@/types";

// How recommendations are scored and picked. Every source of candidates gives each
// track a closeness (0-1: how near it is to what was asked for); the user's taste
// then decides between them:
//
//   score = closeness + TASTE_WEIGHT · taste − penalties   (TASTE_WEIGHT = 0.6)
//   taste = 0.6 · (how near the track is to the user's taste) + 0.4 · (how much they like its artist)

const TASTE_WEIGHT = 0.6;

export type ProfileIndex = {
  neighbourhood: Map<string, number>;
  artists: Map<string, number>;
  trackScores: Map<string, number>;
  /** ids of the songs and artists taken out of the user's taste */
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

/** The song, or one of its artists, was taken out of the user's taste. */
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
  penalties: { recentPlays?: Map<string, number>; previous?: Set<string> } = {}
) => {
  const { track } = candidate;
  let penalty = 0;
  // skipped before
  if ((index.trackScores.get(track.id) || 0) < -0.2) penalty += 0.6;
  // played over and over in the last days
  if ((penalties.recentPlays?.get(track.id) || 0) >= 2) penalty += 0.3;
  // in this mix last time
  if (penalties.previous?.has(track.id)) penalty += 0.35;

  return candidate.closeness + TASTE_WEIGHT * taste(index, track) - penalty;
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

  // spread artists out: a track right after one by the same artist swaps with the
  // next one by someone else (the pass carries on past it, so the swap is checked too)
  for (let i = 1; i < picked.length; i++) {
    if (artistKey(picked[i]) !== artistKey(picked[i - 1])) continue;
    const swap = picked.findIndex(
      (track, j) => j > i && artistKey(track) !== artistKey(picked[i - 1])
    );
    if (swap > i) [picked[i], picked[swap]] = [picked[swap], picked[i]];
  }

  return picked;
};
