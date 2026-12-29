import {
  Candidates,
  artistKey,
  indexProfile,
  isFamiliar,
  pick,
  radioCloseness,
  score,
  spreadFamiliar,
} from "./scoring";
import { GenreShare, MixSlot, ProfileSeed, TasteProfile, Track } from "@/types";
import { GenreModel, PlaylistModel, TasteProfileModel } from "@/models";
import { Listening, analyzedGenres, listeningProfile } from "./listeningProfile";

import { NOT_GENRES } from "../genres";
import { createPlaylist } from "../playlists";
import { getRadio } from "./ytSources";
import { MIX_DESCRIPTION, savedPlaylistIds, updateCover } from "./refreshMixes";

// Genre mixes: one for each of the user's top genres (up to three), next to the
// artist mixes. A track's genre is the one its audio analysis gave it (see
// audioAnalysis); the user's top genres are those of the tracks they like and play
// (see listeningProfile). A mix is a third their liked tracks in the genre, and two
// thirds new tracks from those tracks' radios, the liked ones spread evenly through it.
//
// The genre pages' artists (loadGenres) still tell the genres the user listens to as
// YouTube Music names them (profile.genres), for the Discover sections.

const MAX_GENRE_MIXES = 3;
/** a genre below this share of the user's listening gets no Discover section */
export const MIN_SHARE = 0.12;
/** a genre below this share of the user's listening (by sound) gets no mix */
const MIN_MIX_SHARE = 0.05;
/** a genre needs this many liked tracks in it to make a mix from */
const MIN_LIKED = 5;
/** the analysis's genres that make no mix */
const NOT_MIX_GENRES = ["Non-Music", "Children's"];
/**
 * the share of a mix that is the user's liked tracks: the rest is new to them. Kept to
 * whatever the genre: a genre with many liked tracks gets a longer mix (up to
 * MAX_MIX_LENGTH), one with too few new tracks found a shorter one
 */
const SAVED_SHARE = 1 / 3;
const MIN_MIX_LENGTH = 50;
const MAX_MIX_LENGTH = 75;
/** a mix's new tracks come from the radios of one liked track (each of another artist) per this many tracks */
const TRACKS_PER_SEED = 8;
const MIN_SEEDS = 6;
const MAX_SEEDS = 10;
/** a genre mix is spread over many artists: at most this many tracks by any one */
const TRACKS_PER_ARTIST = 3;

/** How a genre (as the analysis names it) is named in its mix's title. */
const mixName = (genre: string) =>
  ({
    "Folk, World, & Country": "Folk & Country",
    "Funk / Soul": "Funk & Soul",
    "Stage & Screen": "Soundtrack",
  }[genre] || genre);

/** artist → genre → share of the artist's appearances on genre pages (shares add up to 1) */
export type GenreIndex = Map<string, Map<string, number>>;

export const loadGenres = async () => {
  const genres = await GenreModel.find({
    title: { $nin: NOT_GENRES },
    "artists.0": { $exists: true },
  })
    .select({ title: 1, artists: 1 })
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

  return { index };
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
 * radios of their tracks (the votes of those that are on a genre page).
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

/**
 * The genres the user listens to, by share, as YouTube Music's genre pages see them:
 * by their seeds' artists (what they play and save), and a little by the artists they
 * like. Only for the Discover sections (see likedGenres): the mixes go by the tracks'
 * own sound (see listeningProfile).
 */
const genrePageShares = async (profile: TasteProfile, index: GenreIndex) => {
  const seeds = profile.seeds.filter((seed) => seed.track.artists[0]?.id);
  const artistGenres = await seedArtistGenres(seeds, index);

  const bySeeds = new Map<string, number>();
  for (const seed of seeds)
    addShares(bySeeds, artistGenres.get(seed.track.artists[0].id!), seed.weight);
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
  return [...shares]
    .map(([title, share]) => ({ title, share }))
    .filter((genre) => genre.share > 0.01)
    .sort((a, b) => b.share - a.share);
};

type GenrePlan = {
  /** the analysis's genre ("Hip Hop") */
  genre: string;
  relevance: number;
  /** the user's liked tracks in the genre, the most played first */
  liked: Track[];
};

/**
 * The user's top genres, by the sound of the tracks they like and play (see
 * listeningProfile), each with enough liked tracks in it to make a mix from; and the
 * genres of the mixes they saved, whatever their share.
 */
const planGenreMixes = (
  profile: TasteProfile,
  listening: Listening,
  keep: Set<string>
) => {
  const scores = new Map(profile.trackScores.map((entry) => [entry.id, entry.score]));
  const likedIn = (genre: string) =>
    listening.liked
      .filter((liked) => liked.genre == genre)
      .sort((a, b) => (scores.get(b.track.id) || 0) - (scores.get(a.track.id) || 0))
      .map((liked) => liked.track);

  const plans: GenrePlan[] = [];
  for (const { title, share } of listening.genres) {
    if (plans.length >= MAX_GENRE_MIXES || share < MIN_MIX_SHARE) break;
    if (keep.has(title) || NOT_MIX_GENRES.includes(title)) continue;
    const liked = likedIn(title);
    if (liked.length < MIN_LIKED) continue;
    plans.push({ genre: title, relevance: share, liked });
  }
  // saved genre mixes stay, however little the user plays the genre now
  for (const genre of keep) {
    const liked = likedIn(genre);
    if (liked.length)
      plans.push({
        genre,
        relevance: listening.genres.find((g) => g.title == genre)?.share || 0,
        liked,
      });
  }
  return plans;
};

/**
 * A genre mix: many of the user's liked tracks in the genre, and new ones from the
 * radios of a few of them (of different artists), those of the genre's sound first.
 */
const buildGenreMix = async (
  profile: TasteProfile,
  plan: GenrePlan,
  previous: Set<string>,
  /** the artists the artist mixes are named after (by name), played down here */
  artistMixes: Set<string>
) => {
  const profileIndex = indexProfile(profile);
  const candidates = new Candidates();

  // longer for a genre with many liked tracks, so that they stay a third of it
  const length = Math.round(
    Math.min(
      MAX_MIX_LENGTH,
      Math.max(MIN_MIX_LENGTH, plan.liked.length / SAVED_SHARE)
    )
  );
  const seedCount = Math.min(MAX_SEEDS, Math.max(MIN_SEEDS, Math.round(length / TRACKS_PER_SEED)));

  const seeds: Track[] = [];
  const seedArtists = new Set<string>();
  for (const track of plan.liked) {
    if (seeds.length >= seedCount) break;
    if (seedArtists.has(artistKey(track))) continue;
    seedArtists.add(artistKey(track));
    seeds.push(track);
  }
  const radios: Track[][] = [];
  for (const seed of seeds) radios.push((await getRadio(seed.id)).tracks.slice(1));
  const genreOf = await analyzedGenres(radios.flat().map((track) => track.id));

  // a track analyzed as of the genre is in it; one analyzed as of another is not; unknown halfway
  const fit = (track: Track) => {
    const genre = genreOf.get(track.id);
    return genre ? (genre == plan.genre ? 1 : 0.1) : 0.5;
  };

  // the liked tracks: spread over the mix's artists, the most played first
  plan.liked.forEach((track, rank) =>
    candidates.offer(track, 0.9 - 0.3 * (rank / plan.liked.length))
  );
  for (const radio of radios)
    radio.forEach((track, rank) =>
      candidates.offer(track, radioCloseness(rank) * (0.3 + 0.6 * fit(track)))
    );

  const scored = candidates.list().map((candidate) => ({
    track: candidate.track,
    score:
      score(profileIndex, candidate, { previous }) -
      (artistMixes.has(candidate.track.artists[0]?.name) ? 0.2 : 0),
  }));
  const picked = pick(profileIndex, scored, {
    limit: length,
    perArtist: TRACKS_PER_ARTIST,
    familiarShare: SAVED_SHARE,
  });

  // too few new tracks found to fill it: fewer liked ones too, keeping the share (the
  // last picked, the least liked, go)
  const isLiked = (track: Track) => isFamiliar(profileIndex, track);
  const fresh = picked.filter((track) => !isLiked(track)).length;
  let extra =
    picked.length -
    fresh -
    Math.floor((fresh * SAVED_SHARE) / (1 - SAVED_SHARE));
  const kept =
    extra <= 0
      ? picked
      : picked
          .reverse()
          .filter((track) => !(isLiked(track) && extra-- > 0))
          .reverse();
  // picked by score, the liked tracks all come first: spread through the mix instead
  return spreadFamiliar(profileIndex, kept);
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
 * Refreshes the user's genre mixes, and what they listen to (profile.listening, by
 * the tracks' sound, and profile.genres, by the genre pages). Each genre keeps its
 * playlist from one refresh to the next (a saved one stays the same playlist with new
 * tracks); a genre that is no longer among the top ones is hidden, and comes back with
 * its playlist.
 */
export const refreshGenreMixes = async (profile: TasteProfile, artistMixes: MixSlot[]) => {
  const [{ index }, listening] = await Promise.all([loadGenres(), listeningProfile(profile)]);
  const slots: MixSlot[] = [...(profile.genreMixes || [])];
  const made = new Set<string>();
  const genres: GenreShare[] = index.size
    ? await genrePageShares(profile, index)
    : profile.genres || [];

  const saved = await savedPlaylistIds(profile.userId);
  // the mixes the user saved stay (those of the analysis's genres: older mixes went by
  // the genre pages' names)
  const keep = new Set(
    slots
      .filter(
        (slot) =>
          slot.genre &&
          saved.has(slot.playlistId) &&
          listening.liked.some((liked) => liked.genre == slot.genre)
      )
      .map((slot) => slot.genre!)
  );
  const plans = planGenreMixes(profile, listening, keep);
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
      new Set(slot?.trackIds || []),
      named
    );
    if (tracks.length < 10) continue;

    const artists = mainArtists(profile, tracks);
    const name = mixName(plan.genre);
    const title = `${name} Mix`;
    const description = MIX_DESCRIPTION;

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

  for (const slot of slots) if (!made.has(slot.genre!)) slot.active = false;

  const { liked, ...shares } = listening;
  const listened = { ...shares, builtAt: new Date() };
  await TasteProfileModel.updateOne(
    { userId: profile.userId },
    { $set: { genreMixes: slots, genres, listening: listened } }
  );
  profile.genres = genres;
  profile.listening = listened;
  return slots;
};
