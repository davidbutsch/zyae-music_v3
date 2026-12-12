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

/** The New Releases mix: songs from the new releases of artists the user likes. */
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

/** One of a mood's mixes, made from one row of the mood's page. */
export type MoodMix = {
  /** the row's title ("Feeling sad"): the mix's name */
  section: string;
  playlistId: string;
  /** what it held last time, played down on the next refresh */
  trackIds: string[];
  artists: string[];
};

/**
 * A mood followed for the user: the default ones, those their artists point to (their
 * favourites) and those they picked. Once followed it stays (its mixes are kept), but
 * its mixes are only remade while the user plays them.
 */
export type MoodSlot = {
  params: string;
  title: string;
  /** how close its artists are to the user's (0-1, relative to their best mood) */
  relevance: number;
  /** among the user's favourite moods: shown on the home page */
  favorite: boolean;
  /** picked on the explore page */
  picked?: boolean;
  /** taken off the explore page: not followed, nor chosen again by itself */
  removed?: boolean;
  /** when it was last chosen (picked, or newly a favourite): a while after, its mixes are made even unplayed */
  chosenAt: Date;
  refreshedAt?: Date;
  /** asked for: its mixes are being made */
  building?: boolean;
  mixes: MoodMix[];
};

/** A mood the user picked on the explore page (or took off it: picked false). */
export type MoodChoice = { params: string; picked: boolean; at: Date };

/**
 * A song or artist the user took out of their taste: never a seed, kept out of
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
  /** the genres the user listens to, by share, the most first */
  genres?: GenreShare[];
  /** a Discover section for each genre the user likes (listens to, or saved) */
  discover?: DiscoverSet[];
  /** the moods followed for the user, and their mixes */
  moods?: MoodSlot[];
  /** moods picked on or taken off the explore page (applied to `moods` when they are refreshed) */
  moodChoices?: MoodChoice[];
  /** what the user asked to be left out of their recommendations */
  removed?: RemovedFromTaste[];
  releasesMix?: ReleasesMixSlot;
  /** when each release was first noticed, to put the newest new releases first */
  releasesSeen: { id: string; at: Date }[];
  /** the home page's layout, made with the profile (daily): its radios and order */
  home?: { builtAt: Date; sections: HomeSectionPlan[] };
  /** the slow parts of the home feed, kept for a few hours */
  feed?: {
    builtAt: Date;
    newReleases: AlbumCard[];
  };
};
