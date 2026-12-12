import { Candidates, artistKey, indexProfile, pick, score } from "./scoring";
import { GenreShare, MixSlot, ProfileSeed, TasteProfile, Track } from "@/types";
import { GenreModel, PlaylistModel, TasteProfileModel } from "@/models";

import { NOT_GENRES } from "../genres";
import { createPlaylist } from "../playlists";
import { getRadio } from "./ytSources";
import { savedGenres } from "./likedGenres";
import { savedPlaylistIds, updateCover } from "./refreshMixes";

// Genre mixes: one for each of the user's top genres (up to three), next to the
// artist mixes. YouTube Music gives songs no genre, so a song's genre is its lead
// artist's, from the artists on each genre's page (see refreshGenreArtists); an
// artist that is on none of them takes the genres of the artists in its songs'
// radios.

const MAX_GENRE_MIXES = 3;
/** a genre below this share of the user's listening gets no mix */
export const MIN_SHARE = 0.12;
/** a seed counts as in a genre from this share of its artist on */
const SEED_FIT = 0.3;
/** a genre needs this many of the user's seeds in it to make a mix from */
const MIN_SEEDS = 2;
const SEEDS_PER_MIX = 6;
const MIX_LENGTH = 50;
/** a genre mix is spread over many artists: at most this many songs by any one */
const SONGS_PER_ARTIST = 2;

/** artist → genre → share of the artist's appearances on genre pages (shares add up to 1) */
export type GenreIndex = Map<string, Map<string, number>>;

type GenrePage = { title: string; tracks: Track[] };

export const loadGenres = async () => {
  const genres = await GenreModel.find({
    title: { $nin: NOT_GENRES },
    "artists.0": { $exists: true },
  })
    .select({ title: 1, artists: 1, "tracks.results": 1 })
    .lean();

  const counts = new Map<string, Map<string, number>>();
  for (const genre of genres)
    for (const { id, count } of genre.artists || []) {
      if (!counts.has(id)) counts.set(id, new Map());
      counts.get(id)!.set(genre.title, count);
    }

  const index: GenreIndex = new Map();
  for (const [id, byGenre] of counts) {
    const total = [...byGenre.values()].reduce((sum, count) => sum + count, 0);
    index.set(
      id,
      new Map([...byGenre].map(([genre, count]) => [genre, count / total]))
    );
  }

  const pages: GenrePage[] = genres.map((genre) => ({
    title: genre.title,
    tracks: (genre.tracks?.results || []).filter(
      (track) => track.isAvailable !== false && track.artists?.length
    ),
  }));
  return { index, pages };
};

const addShares = (
  into: Map<string, number>,
  shares: Map<string, number> | undefined,
  weight: number
) => shares?.forEach((share, genre) => into.set(genre, (into.get(genre) || 0) + share * weight));

const normalised = (shares: Map<string, number>) => {
  const total = [...shares.values()].reduce((sum, share) => sum + share, 0);
  return total
    ? new Map([...shares].map(([genre, share]) => [genre, share / total]))
    : shares;
};

/**
 * Each seed artist's genres: from the genre pages, or else from the artists in the
 * radios of their songs (the votes of those that are on a genre page).
 */
const seedArtistGenres = async (seeds: ProfileSeed[], index: GenreIndex) => {
  const genres: GenreIndex = new Map();
  const unknown = new Map<string, ProfileSeed[]>();
  for (const seed of seeds) {
    const artist = seed.track.artists[0]?.id;
    if (!artist) continue;
    if (index.has(artist)) genres.set(artist, index.get(artist)!);
    else unknown.set(artist, [...(unknown.get(artist) || []), seed]);
  }

  for (const [artist, artistSeeds] of unknown) {
    const votes = new Map<string, number>();
    for (const seed of artistSeeds.slice(0, 2))
      for (const track of (await getRadio(seed.track.id)).tracks.slice(1))
        addShares(votes, index.get(track.artists[0]?.id || ""), 1);
    if (votes.size) genres.set(artist, normalised(votes));
  }
  return genres;
};

type GenrePlan = {
  genre: string;
  relevance: number;
  seeds: ProfileSeed[];
};

/**
 * The user's top genres: by their seeds (what they play and save), and a little by
 * the artists they like, as shares of their listening. Each needs a few seeds to be
 * made from.
 */
const planGenreMixes = async (
  profile: TasteProfile,
  index: GenreIndex,
  /** the genres of the mixes the user saved: always made, on top of the top ones */
  keep: Set<string>
) => {
  const seeds = profile.seeds.filter((seed) => seed.track.artists[0]?.id);
  const artistGenres = await seedArtistGenres(seeds, index);
  const genresOf = (seed: ProfileSeed) => artistGenres.get(seed.track.artists[0].id!);

  const bySeeds = new Map<string, number>();
  for (const seed of seeds) addShares(bySeeds, genresOf(seed), seed.weight);
  const byArtists = new Map<string, number>();
  for (const artist of profile.artists)
    if (artist.weight > 0) addShares(byArtists, index.get(artist.id), artist.weight);

  const seedShares = normalised(bySeeds);
  const artistShares = normalised(byArtists);
  const shares = new Map<string, number>();
  for (const genre of new Set([...seedShares.keys(), ...artistShares.keys()]))
    shares.set(
      genre,
      0.6 * (seedShares.get(genre) || 0) + 0.4 * (artistShares.get(genre) || 0)
    );

  const seedsIn = (genre: string) => {
    const fit = (seed: ProfileSeed) => genresOf(seed)?.get(genre) || 0;
    return seeds
      .filter((seed) => fit(seed) >= SEED_FIT)
      .sort((a, b) => b.weight * fit(b) - a.weight * fit(a));
  };

  const plans: GenrePlan[] = [];
  let top = 0;
  for (const [genre, share] of [...shares].sort((a, b) => b[1] - a[1])) {
    if (top >= MAX_GENRE_MIXES || share < MIN_SHARE) break;
    if (keep.has(genre)) continue;
    const genreSeeds = seedsIn(genre);
    if (genreSeeds.length < MIN_SEEDS) continue;
    plans.push({ genre, relevance: share, seeds: genreSeeds.slice(0, SEEDS_PER_MIX) });
    top++;
  }
  // saved genre mixes stay, however little the user plays the genre now
  for (const genre of keep)
    plans.push({
      genre,
      relevance: shares.get(genre) || 0,
      seeds: seedsIn(genre).slice(0, SEEDS_PER_MIX),
    });
  return { plans, artistGenres, shares };
};

const buildGenreMix = async (
  profile: TasteProfile,
  plan: GenrePlan,
  page: GenrePage | undefined,
  index: GenreIndex,
  previous: Set<string>,
  /** the artists the artist mixes are named after (by name), played down here */
  artistMixes: Set<string>
) => {
  const profileIndex = indexProfile(profile);
  const candidates = new Candidates();
  // how far a track is in the genre: its lead artist's share; unknown artists halfway
  const fit = (track: Track) => {
    const shares = index.get(track.artists[0]?.id || "");
    return shares ? shares.get(plan.genre) || 0 : 0.5;
  };

  for (const seed of plan.seeds) {
    candidates.offer(seed.track, 0.8);
    (await getRadio(seed.track.id)).tracks.forEach((track, rank) =>
      candidates.offer(
        track,
        (1 - rank / 60) * (0.7 + 0.3 * seed.weight) * (0.5 + 0.5 * fit(track))
      )
    );
  }
  // the genre's popular songs, for something new
  for (const track of page?.tracks || []) candidates.offer(track, 0.45);
  // the user's own favourites in the genre
  for (const entry of profile.neighbourhood)
    if (index.has(entry.track.artists[0]?.id || "") && fit(entry.track) >= 0.5)
      candidates.offer(entry.track, 0.4 * entry.weight);

  const scored = candidates.list().map((candidate) => ({
    track: candidate.track,
    score:
      score(profileIndex, candidate, { previous }) -
      (artistMixes.has(candidate.track.artists[0]?.name) ? 0.2 : 0),
  }));
  return pick(profileIndex, scored, {
    limit: MIX_LENGTH,
    perArtist: SONGS_PER_ARTIST,
    familiarShare: 0.3,
  });
};

/** The artists it plays most, by how much the user likes them, for under its cover. */
const mainArtists = (profile: TasteProfile, tracks: Track[]) => {
  const weight = new Map(profile.artists.map((artist) => [artist.id, artist.weight]));
  const names = new Map<string, string>();
  const plays = new Map<string, number>();
  for (const track of tracks) {
    names.set(artistKey(track), track.artists[0].name);
    plays.set(artistKey(track), (plays.get(artistKey(track)) || 0) + 1);
  }
  return [...plays.keys()]
    .sort(
      (a, b) =>
        (plays.get(b) || 0) * (1 + (weight.get(b) || 0)) -
        (plays.get(a) || 0) * (1 + (weight.get(a) || 0))
    )
    .map((id) => names.get(id)!)
    .slice(0, 4);
};

/**
 * Refreshes the user's genre mixes. Each genre keeps its playlist from one refresh to
 * the next (a saved one stays the same playlist with new songs); a genre that is no
 * longer among the top ones is hidden, and comes back with its playlist.
 */
export const refreshGenreMixes = async (profile: TasteProfile, artistMixes: MixSlot[]) => {
  const { index, pages } = await loadGenres();
  const slots: MixSlot[] = [...(profile.genreMixes || [])];
  const made = new Set<string>();
  let genres: GenreShare[] = profile.genres || [];

  if (index.size) {
    const saved = await savedPlaylistIds(profile.userId);
    const keep = new Set([
      ...slots
        .filter((slot) => slot.genre && saved.has(slot.playlistId))
        .map((slot) => slot.genre!),
      // genres the user saved always get a mix (when there is enough to make one from)
      ...(await savedGenres(profile.userId))
        .map((genre) => genre.title)
        .filter((title) => pages.some((page) => page.title == title)),
    ]);
    const { plans, shares } = await planGenreMixes(profile, index, keep);
    genres = [...shares]
      .map(([title, share]) => ({ title, share }))
      .filter((genre) => genre.share > 0.01)
      .sort((a, b) => b.share - a.share);
    const named = new Set(
      artistMixes
        .filter((slot) => slot.active && slot.artists?.length)
        .map((slot) => slot.artists![0])
    );

    for (const plan of plans) {
      const slot = slots.find((slot) => slot.genre == plan.genre);
      const tracks = await buildGenreMix(
        profile,
        plan,
        pages.find((page) => page.title == plan.genre),
        index,
        new Set(slot?.trackIds || []),
        named
      );
      if (tracks.length < 10) continue;

      const artists = mainArtists(profile, tracks);
      const title = `${plan.genre} Mix`;
      const description = `Made for you from the ${plan.genre} you listen to, with ${artists
        .slice(0, 3)
        .join(", ")} and more. Changes as you listen.`;

      const playlist =
        (slot && (await PlaylistModel.findById(slot.playlistId))) ||
        (await createPlaylist({
          title,
          description,
          author: { name: "Zyae Music", id: null },
          tracks,
        }));
      playlist.title = title;
      playlist.description = description;
      playlist.tracks = tracks;
      playlist.trackCount = tracks.length;
      playlist.cover = { kind: "mix" };
      await updateCover(playlist, tracks);
      await playlist.save();

      const next: MixSlot = {
        playlistId: playlist.id,
        active: true,
        trackIds: tracks.map((t) => t.id),
        artists,
        genre: plan.genre,
        relevance: plan.relevance,
      };
      if (slot) slots[slots.indexOf(slot)] = next;
      else slots.push(next);
      made.add(plan.genre);
    }
  }

  for (const slot of slots) if (!made.has(slot.genre!)) slot.active = false;

  await TasteProfileModel.updateOne(
    { userId: profile.userId },
    { $set: { genreMixes: slots, genres } }
  );
  profile.genres = genres;
  return slots;
};
