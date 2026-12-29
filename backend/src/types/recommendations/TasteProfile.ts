import { AlbumCard } from "../albums";
import { HomeSectionPlan } from "./HomeFeed";
import { Track } from "../tracks";
import { Types } from "mongoose";

export type WeightedArtist = { id: string; name: string; weight: number };

/** A track the profile is built around, with the artists on it. */
export type ProfileSeed = { track: Track; weight: number };

/** A mix playlist kept for the user. The slot keeps its playlist when refreshed. */
export type MixSlot = {
  playlistId: string;
  active: boolean;
  /** what it held last time, played down on the next refresh so mixes change */
  trackIds: string[];
  /** its main artists, shown under its cover */
  artists?: string[];
  /** an artist mix's anchor (artist id): kept while the user has the mix saved */
  anchor?: string;
  /** a genre mix's genre (the Genre's title); artist mixes have none */
  genre?: string;
  /** how much of what the user listens to it stands for (0-1): mixes are shown by it */
  relevance?: number;
};

/** The New Releases mix: tracks from the new releases of artists the user likes. */
export type ReleasesMixSlot = {
  playlistId: string;
  active: boolean;
  /** the releases it was made from (ids), to remake it only when they change */
  releaseIds: string[];
  /** its artists, the best liked first, shown under its cover */
  artists: string[];
};

/** A genre's share of what the user listens to (0-1), by its artists (see refreshGenreMixes). */
export type GenreShare = { title: string; share: number };

/** A genre, style or mood's share of what the user listens to (0-1), by the tracks' sound. */
export type ListeningShare = { title: string; share: number };

/**
 * What the user listens to most, by their tracks' audio analysis (see
 * listeningProfile): each liked or played track counts by how much they like it.
 */
export type ListeningProfile = {
  builtAt: Date;
  /** the analysis's genres ("Hip Hop"), the most first */
  genres: ListeningShare[];
  /** its styles ("Hip Hop---Trap") */
  styles: ListeningShare[];
  /** its moods ("dark") */
  moods: ListeningShare[];
};

/** A playlist on Discover: one of a genre's featured playlists, tuned to the user. */
export type DiscoverPlaylist = {
  /** the featured playlist it was made from */
  sourceId: string;
  playlistId: string;
};

/** A genre's Discover section: tuned versions of the genre's featured playlists. */
export type DiscoverSet = {
  /** the Genre's title */
  genre: string;
  builtAt: Date;
  playlists: DiscoverPlaylist[];
};

/**
 * One of the user's Daily Moods: a group of their liked tracks that sound alike, and
 * the playlist of new tracks that sound like them, remade daily (see dailyMoods).
 */
export type DailyMood = {
  playlistId: string;
  title: string;
  /** its liked tracks (ids), the most typical first: tomorrow's moods are matched by them */
  members: string[];
  /** what it held last time, left out of the next one so it changes daily */
  trackIds: string[];
  /** its main artists, shown under its cover */
  artists: string[];
};

/**
 * A track or artist the user took out of their taste: never a seed, kept out of
 * mixes and radios, and its artist's weight held at -1.
 */
export type RemovedFromTaste = {
  type: "track" | "artist";
  id: string;
  name: string;
  at: Date;
};

/**
 * What a user likes, rebuilt from their listens and saved items (see
 * buildTasteProfile). Every weight is between 0 and 1.
 */
export type TasteProfile = {
  userId: Types.ObjectId;
  builtAt: Date;
  /** listens recorded since it was built; it is rebuilt after enough of them */
  listensSinceBuild: number;
  /** artists, by how much the user likes them (also related artists, weighted less) */
  artists: WeightedArtist[];
  /** the tracks the profile was built around */
  seeds: ProfileSeed[];
  /** tracks near the user's taste: what the seeds' radios have in common */
  neighbourhood: { track: Track; weight: number }[];
  /** the user's own listens, per track: above 0 liked, below 0 skipped */
  trackScores: { id: string; score: number }[];
  mixes: MixSlot[];
  /** mixes of the user's top genres, kept per genre */
  genreMixes?: MixSlot[];
  /** the genres the user listens to (as the genre pages name them), by share, the most first */
  genres?: GenreShare[];
  /** the genres, styles and moods the user listens to, by the tracks' sound */
  listening?: ListeningProfile;
  /** a Discover section for each genre the user likes (listens to, or saved) */
  discover?: DiscoverSet[];
  /** the user's liked tracks grouped by sound, a playlist each, remade daily */
  dailyMoods?: { builtAt: Date; moods: DailyMood[] };
  /** what the user asked to be left out of their recommendations */
  removed?: RemovedFromTaste[];
  releasesMix?: ReleasesMixSlot;
  /** when each release was first noticed, to put the newest new releases first */
  releasesSeen: { id: string; at: Date }[];
  /** the home page's layout, made with the profile (daily): its radios and order */
  home?: {
    builtAt: Date;
    /** HOME_LAYOUT_VERSION when it was made: older layouts are made again */
    version?: number;
    sections: HomeSectionPlan[];
  };
  /** the slow parts of the home feed, kept for a few hours */
  feed?: {
    builtAt: Date;
    newReleases: AlbumCard[];
  };
};
