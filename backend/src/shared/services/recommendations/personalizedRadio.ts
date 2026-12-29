import {
  Candidates,
  artistKey,
  indexProfile,
  pick,
  isFamiliar,
  radioCloseness,
  radioPivot,
  sameTrack,
  score,
  spreadArtists,
  TUNING,
} from "./scoring";
import { fillPlayCounts } from "./playCounts";
import { TasteProfile, Track } from "@/types";
import { getRadio, getRelatedTracks } from "./ytSources";
import { median } from "./mainstream";
import { soundAlikes } from "./soundIndex";

/** at most this many tracks by one artist */
const PER_ARTIST = 4;

/** Two lists as one, each spread evenly through it and in its own order. */
const interleave = <T>(a: T[], b: T[]): T[] =>
  [a, b]
    .flatMap((list) => list.map((item, i) => ({ item, at: (i + 0.5) / list.length })))
    .sort((x, y) => x.at - y.at)
    .map(({ item }) => item);

/**
 * Tracks similar to a track, chosen with the user's taste. YouTube Music's radio for
 * a track alone is what most listeners of it like, which leans mainstream; here it is
 * one source among several, and the user's profile decides between them:
 * - the track's radio and its "You might also like" tracks (closest)
 * - the radios of the user's own favourite tracks that share artists with this
 *   track's radio: similar music, from what the user already likes
 * - tracks from the user's taste neighbourhood by artists in this track's radio
 * - tracks from the candidate pool that sound like it (see soundIndex), up to half of the
 *   radio (TUNING.radio.soundShare): the ones YouTube would not have suggested. As many
 *   as are near enough, so a seed with few of them keeps more of the rest
 *
 * The track itself comes first. Without a profile it is the plain radio.
 *
 * Popularity costs (see TUNING.radio): the best candidates get their play counts
 * looked up, then are scored again. `playLookups` caps the album pages looked up
 * while waiting (0: only counts known already; the rest are looked up afterwards).
 */
export const personalizedRadio = async (
  trackId: string,
  profile: TasteProfile | null,
  {
    limit = 50,
    recentPlays,
    playLookups = 8,
  }: {
    limit?: number;
    recentPlays?: Map<string, number>;
    playLookups?: number;
  } = {}
): Promise<Track[]> => {
  const { tracks: radio, related } = await getRadio(trackId);
  if (!radio.length || !profile?.seeds.length) return radio.slice(0, limit);

  const seed = radio.find((track) => track.id == trackId) || radio[0];
  const candidates = new Candidates(new Set([seed.id]));

  const { rankDecay, popularityCost, soundShare, soundTaste } = TUNING.radio;
  radio.forEach((track, rank) =>
    candidates.offer(track, radioCloseness(rank, rankDecay))
  );
  if (related)
    (await getRelatedTracks(related)).forEach((track, i) =>
      candidates.offer(track, 0.7 - i / 60)
    );

  const radioArtists = new Set(
    radio.flatMap((track) => track.artists.map((artist) => artist.id))
  );
  radioArtists.delete(null);
  const sharesArtist = (track: Track) =>
    track.artists.some((artist) => artist.id && radioArtists.has(artist.id));

  // the user's favourites near this track (seeds are sorted, best first)
  const bridges = profile.seeds
    .filter((entry) => entry.track.id != seed.id && sharesArtist(entry.track))
    .slice(0, 2);
  for (const bridge of bridges) {
    candidates.offer(bridge.track, 0.5);
    (await getRadio(bridge.track.id)).tracks.forEach((track, rank) =>
      candidates.offer(track, 0.5 * radioCloseness(rank, rankDecay))
    );
  }

  for (const entry of profile.neighbourhood)
    if (sharesArtist(entry.track))
      candidates.offer(entry.track, 0.35 * entry.weight);

  const index = indexProfile(profile);
  // scored without popularity first: only the best could be picked, so only their
  // play counts are looked up (best first), then all are scored with it
  const first = candidates
    .list()
    .map((candidate) => ({
      candidate,
      score: score(index, candidate, { recentPlays }),
    }))
    .sort((a, b) => b.score - a.score);
  const contenders = first.slice(0, 2 * limit).map(({ candidate }) => candidate);
  const withPlays = await fillPlayCounts(
    contenders.map((candidate) => candidate.track),
    { maxAlbums: playLookups }
  );
  // a track with no known count is scored as a typical one: unknown must not mean free
  const known = withPlays
    .map((track) => track.views)
    .filter((v): v is number => !!v)
    .sort((a, b) => a - b);
  const typical = known.length ? known[known.length >> 1] : undefined;
  // popularity costs from a point set by YouTube's radio for this track
  const views = new Map(withPlays.map((track) => [track.id, track.views]));
  const pivot = radioPivot(
    median(radio.map((t) => t.views ?? views.get(t.id)).filter((v): v is number => !!v))
  );
  const scored = contenders.map((candidate, i) => ({
    track: withPlays[i],
    score: score(
      index,
      { ...candidate, track: { ...withPlays[i], views: withPlays[i].views ?? typical } },
      { recentPlays, popularityCost, pivot }
    ),
  }));

  // sound-alikes: new to the user, and scored by their sound rather than by YouTube
  const length = limit - 1;
  const alike = (await soundAlikes(seed.id, radio)).filter(
    ({ track }) => !isFamiliar(index, track)
  );
  const alikePlays = await fillPlayCounts(
    alike.map(({ track }) => track),
    { maxAlbums: playLookups, budgetMs: 2000 }
  );
  const sounding = pick(
    index,
    alike.map(({ similarity }, i) => {
      const track = alikePlays[i];
      return {
        track,
        score: score(
          index,
          { closeness: similarity, track: { ...track, views: track.views ?? typical } },
          { recentPlays, popularityCost, pivot, tasteWeight: soundTaste }
        ),
      };
    }),
    { limit: Math.floor(length * soundShare), perArtist: 2, familiarShare: 0 }
  );

  // the rest as before, artists' caps counting the sound-alikes
  const taken = new Set(sounding.flatMap((track) => [track.id, sameTrack(track)]));
  const limits = new Map<string, number>();
  for (const track of sounding)
    limits.set(artistKey(track), (limits.get(artistKey(track)) ?? PER_ARTIST) - 1);
  const rest = pick(
    index,
    scored.filter(({ track }) => !taken.has(track.id) && !taken.has(sameTrack(track))),
    {
      limit: length - sounding.length,
      perArtist: PER_ARTIST,
      familiarShare: 0.4,
      limits,
    }
  );

  return [seed, ...spreadArtists(interleave(rest, sounding))];
};
