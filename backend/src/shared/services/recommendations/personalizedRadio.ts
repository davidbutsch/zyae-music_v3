import { Candidates, indexProfile, pick, score } from "./scoring";
import { TasteProfile, Track } from "@/types";
import { getRadio, getRelatedSongs } from "./ytSources";

/**
 * Songs similar to a track, chosen with the user's taste. YouTube Music's radio for
 * a track alone is what most listeners of it like, which leans mainstream; here it is
 * one source among several, and the user's profile decides between them:
 * - the track's radio and its "You might also like" songs (closest)
 * - the radios of the user's own favourite tracks that share artists with this
 *   track's radio: similar music, from what the user already likes
 * - tracks from the user's taste neighbourhood by artists in this track's radio
 *
 * The track itself comes first. Without a profile it is the plain radio.
 */
export const personalizedRadio = async (
  trackId: string,
  profile: TasteProfile | null,
  {
    limit = 50,
    recentPlays,
  }: { limit?: number; recentPlays?: Map<string, number> } = {}
): Promise<Track[]> => {
  const { tracks: radio, related } = await getRadio(trackId);
  if (!radio.length || !profile?.seeds.length) return radio.slice(0, limit);

  const seed = radio.find((track) => track.id == trackId) || radio[0];
  const candidates = new Candidates(new Set([seed.id]));

  radio.forEach((track, rank) => candidates.offer(track, 1 - rank / 60));
  if (related)
    (await getRelatedSongs(related)).forEach((track, i) =>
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
      candidates.offer(track, 0.5 * (1 - rank / 50))
    );
  }

  for (const entry of profile.neighbourhood)
    if (sharesArtist(entry.track))
      candidates.offer(entry.track, 0.35 * entry.weight);

  const index = indexProfile(profile);
  const scored = candidates.list().map((candidate) => ({
    track: candidate.track,
    score: score(index, candidate, { recentPlays }),
  }));

  return [
    seed,
    ...pick(index, scored, {
      limit: limit - 1,
      perArtist: 4,
      familiarShare: 0.4,
    }),
  ];
};
