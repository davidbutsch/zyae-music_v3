import { getRadio, toTrack } from "./ytSources";
import {
  Candidates,
  ProfileIndex,
  indexProfile,
  isFamiliar,
  pick,
  radioCloseness,
  score,
  taste,
} from "./scoring";
import { DiscoverSet, FeaturedPlaylist, GenericCard, TasteProfile, Track } from "@/types";
import { GenreModel, PlaylistModel, TasteProfileModel } from "@/models";
import { Logger, ytMusic } from "@/loaders";
import {
  DISCOVER_BANNER_VERSION,
  DISCOVER_COVER_VERSION,
  discoverCoverArtist,
  removeCovers,
  updateDiscoverCover,
} from "../covers";
import { createPlaylist } from "../playlists";

import { likedGenres } from "./likedGenres";
import { radioArtists } from "./startRadio";
import { savedPlaylistIds } from "./refreshMixes";

// Discover: for each genre the user likes, a few of the playlists YouTube Music
// features on the genre's page, tuned to the user (near what they play, but mostly
// tracks they have not heard).
//
// Which playlists is decided from the artists YouTube Music names under each (no
// lookups); only the chosen ones are opened. Remade weekly.

const PLAYLISTS = 4;
const LENGTH = 40;
const MIN_LENGTH = 15;
const DAY = 24 * 60 * 60 * 1000;
export const DISCOVER_TTL = 7 * DAY;
/** artists liked this much are ones the user knows well: a playlist of only them is no discovery */
const WELL_KNOWN = 0.6;
/**
 * The featured playlists nearest the user, by the artists named under them (by name:
 * YouTube Music gives no ids there), YouTube Music's order counting a little. Those of
 * only artists the user knows well are left out, as are those that name none of their
 * artists when others do.
 */
const choosePlaylists = (featured: FeaturedPlaylist[], profile: TasteProfile) => {
  const byName = new Map(
    profile.artists
      .filter((artist) => artist.name)
      .map((artist) => [artist.name.toLowerCase(), artist.weight])
  );
  const scored = featured.map((playlist, position) => {
    const weights = playlist.artists.map((name) => byName.get(name.toLowerCase()) || 0);
    const known = weights.filter((weight) => weight > 0);
    const wellKnown =
      weights.length > 0 && weights.every((weight) => weight >= WELL_KNOWN);
    const closeness = known.reduce((sum, weight) => sum + weight, 0);
    return {
      playlist,
      known: known.length,
      wellKnown,
      score: (closeness + 0.05) / (1 + position / 40),
    };
  });
  const anyKnown = scored.some((entry) => entry.known > 0);
  return scored
    .filter((entry) => !entry.wellKnown && (!anyKnown || entry.known > 0))
    .sort((a, b) => b.score - a.score)
    .slice(0, PLAYLISTS)
    .map((entry) => entry.playlist);
};

/**
 * A featured playlist tuned to the user: its tracks, and the radios of the two of them
 * nearest the user's taste, scored by their taste, with tracks by artists they hardly
 * know brought forward and only a few they already like.
 */
const tunePlaylist = async (
  source: FeaturedPlaylist,
  index: ProfileIndex,
  previous: Set<string>
): Promise<Track[]> => {
  let tracks: Track[] = [];
  try {
    const playlist = await ytMusic.getPlaylist(source.id);
    tracks = (playlist.tracks || [])
      .filter((track: any) => track?.isAvailable !== false)
      .map(toTrack)
      .filter((track: Track | null): track is Track => !!track);
  } catch {
    return [];
  }
  if (!tracks.length) return [];

  const candidates = new Candidates();
  tracks.forEach((track, rank) =>
    candidates.offer(track, 0.75 * (1 - rank / (2 * tracks.length)))
  );

  const nearest = [...tracks]
    .map((track) => ({ track, taste: taste(index, track) }))
    .sort((a, b) => b.taste - a.taste)
    .slice(0, 2)
    .map((entry) => entry.track);
  for (const seed of nearest)
    (await getRadio(seed.id)).tracks
      .slice(1)
      .forEach((track, rank) => candidates.offer(track, 0.5 * radioCloseness(rank)));

  const novelty = (track: Track) => {
    if (isFamiliar(index, track)) return 0;
    const weight = index.artists.get(track.artists[0]?.id || "") || 0;
    return weight < 0.3 ? 0.15 : 0;
  };
  const scored = candidates.list().map((candidate) => ({
    track: candidate.track,
    score: score(index, candidate, { previous }) + novelty(candidate.track),
  }));
  return pick(index, scored, { limit: LENGTH, perArtist: 2, familiarShare: 0.15 });
};

/**
 * The artists on the covers of the user's Discover playlists (by lowercase name), but
 * the one given: each cover has an artist of its own.
 */
const takenArtists = async (playlistIds: string[], except: string) => {
  const playlists = await PlaylistModel.find({
    _id: { $in: playlistIds.filter((id) => id != except) },
    "cover.kind": "discover",
  })
    .select({ cover: 1 })
    .lean();
  return new Set(
    playlists
      .map((playlist) => discoverCoverArtist(playlist.cover?.key).toLowerCase())
      .filter(Boolean)
  );
};

/**
 * Gives the Discover playlists made before their covers were the cover they have now,
 * or drawn before the covers' (or their banners') last change of look, the cover they
 * have now.
 */
export const upgradeDiscoverCovers = async (sets: DiscoverSet[]) => {
  const ids = sets.flatMap((set) => set.playlists.map((slot) => slot.playlistId));
  const stale = await PlaylistModel.find({
    _id: { $in: ids },
    $or: [
      { "cover.kind": { $ne: "discover" } },
      { "cover.key": { $not: new RegExp(`^${DISCOVER_COVER_VERSION}\\|`) } },
      { banner: { $not: new RegExp(`~banner-${DISCOVER_BANNER_VERSION}-`) } },
    ],
  });
  for (const playlist of stale) {
    const set = sets.find((set) => set.playlists.some((slot) => slot.playlistId == playlist.id));
    if (!set) continue;
    await updateDiscoverCover(playlist, set.genre, await takenArtists(ids, playlist.id));
    await playlist.save();
  }
};

/**
 * Remakes the Discover sections that are due: those of genres the user newly likes,
 * and those older than a week. A Discover playlist that is made again keeps its
 * playlist; one that is not chosen any more is deleted, unless the user saved it.
 */
export const refreshDiscovery = async (profile: TasteProfile) => {
  const liked = await likedGenres(profile.userId, profile);
  const sets: DiscoverSet[] = [...(profile.discover || [])];
  const due = liked.filter((genre) => {
    const set = sets.find((set) => set.genre == genre.title);
    return !set || Date.now() - new Date(set.builtAt).getTime() > DISCOVER_TTL;
  });
  await upgradeDiscoverCovers(sets);
  if (!due.length) return sets;

  const [genres, saved] = await Promise.all([
    GenreModel.find({ title: { $in: due.map((genre) => genre.title) } })
      .select({ title: 1, featured: 1 })
      .lean(),
    savedPlaylistIds(profile.userId),
  ]);
  const index = indexProfile(profile);

  for (const { title } of due) {
    try {
      const genre = genres.find((genre) => genre.title == title);
      const old = sets.find((set) => set.genre == title);
      const playlists: DiscoverSet["playlists"] = [];

      for (const source of choosePlaylists(genre?.featured || [], profile)) {
        const slot = old?.playlists.find((slot) => slot.sourceId == source.id);
        const existing = slot && (await PlaylistModel.findById(slot.playlistId));
        const tracks = await tunePlaylist(
          source,
          index,
          new Set((existing?.tracks || []).map((track) => track.id))
        );
        if (tracks.length < MIN_LENGTH) continue;

        const description = `Tuned for you from YouTube Music's ${source.title}: ${title} near what you play, mostly new to you.`;
        const playlist =
          existing ||
          (await createPlaylist({
            title: source.title,
            description,
            author: { name: "Zyae Music", id: null },
            tracks,
          }));
        playlist.title = source.title;
        playlist.description = description;
        playlist.tracks = tracks;
        playlist.trackCount = tracks.length;
        await updateDiscoverCover(
          playlist,
          title,
          await takenArtists(
            [
              ...sets.flatMap((set) => set.playlists.map((slot) => slot.playlistId)),
              ...playlists.map((slot) => slot.playlistId),
            ],
            playlist.id
          )
        );
        await playlist.save();
        playlists.push({ sourceId: source.id, playlistId: playlist.id });
      }

      // the ones not made again go, unless saved
      for (const slot of old?.playlists || [])
        if (
          !playlists.some((kept) => kept.playlistId == slot.playlistId) &&
          !saved.has(slot.playlistId)
        ) {
          await removeCovers(slot.playlistId);
          await PlaylistModel.deleteOne({ _id: slot.playlistId });
        }

      const set: DiscoverSet = { genre: title, builtAt: new Date(), playlists };
      if (old) sets[sets.indexOf(old)] = set;
      else sets.push(set);
    } catch (err) {
      Logger.error(`Discover ${title} for ${profile.userId} failed: ${err}`);
    }
  }

  await TasteProfileModel.updateOne({ userId: profile.userId }, { $set: { discover: sets } });
  profile.discover = sets;
  return sets;
};

/** A Discover section's cards: its playlists, each by a few of their artists. */
export const discoverCards = async (set: DiscoverSet): Promise<GenericCard[]> => {
  const playlists = await PlaylistModel.find({
    _id: { $in: set.playlists.map((slot) => slot.playlistId) },
  })
    .select({ id: 1, title: 1, thumbnails: 1, "tracks.artists": 1 })
    .lean();
  return set.playlists.flatMap((slot): GenericCard[] => {
    const playlist = playlists.find((playlist) => playlist.id == slot.playlistId);
    if (!playlist) return [];
    return [
      {
        id: playlist.id,
        type: "playlist",
        title: playlist.title,
        thumbnails: playlist.thumbnails,
        sub: radioArtists(playlist.tracks as Track[], 3).join(", "),
      },
    ];
  });
};
