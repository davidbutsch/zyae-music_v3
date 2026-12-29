import { AlbumCard } from "../albums";
import { GenericCard, Palette, Thumbnail } from "../misc";
import { PlaylistCard } from "../playlists";
import { Track } from "../tracks";

/** A radio as the home page shows it: its cover, its main artists and first tracks. */
export type HomeRadio = {
  id: string;
  title: string;
  thumbnails: Thumbnail[];
  palette: Palette;
  trackCount: number;
  artists: string[];
  tracks: Track[];
  /** the track it starts from */
  seed?: Track;
};

/**
 * The home page's sections after the mixes and "Jump back in", in the order the
 * server chose for the day.
 */
export type HomeSection =
  | { type: "radio"; radio: HomeRadio }
  | {
      type: "albums";
      title: string;
      albums: AlbumCard[];
      /** shown first, before the albums: the New Releases mix */
      playlist?: PlaylistCard;
    }
  | {
      type: "videos";
      title: string;
      /** the playlist they come from, played on from the chosen video */
      playlistId: string;
      tracks: Track[];
    }
  | {
      type: "artistVideos";
      /** one of the user's top artists */
      artist: { id: string; name: string };
      /** the artist's music videos playlist (where "More" goes) */
      playlistId: string;
      tracks: Track[];
    }
  | {
      type: "discover";
      /** "Discover Hip-Hop" */
      title: string;
      /** the genre's params, for its page */
      params: string;
      /** tuned playlists, then artists */
      items: GenericCard[];
    };

/** How the day's home page is laid out: what each section is, in order. */
export type HomeSectionPlan =
  | { type: "radio"; playlistId: string }
  | { type: "newReleases" }
  | { type: "trendingVideos" }
  /** a top artist's music videos, kept with the layout (looked up when it is built) */
  | {
      type: "artistVideos";
      artistId: string;
      name: string;
      playlistId: string;
      tracks: Track[];
    }
  /** a genre's Discover section, by the genre's title */
  | { type: "discover"; genre: string };

export type HomeFeed = {
  /** true while the user's first profile is still being built */
  building: boolean;
  /** nothing to recommend from yet (no saved artists, nothing played or liked):
   * the page asks for a few favourite artists */
  needsOnboarding: boolean;
  mixes: PlaylistCard[];
  /** the user's Daily Moods (see dailyMoods) */
  dailyMoods: PlaylistCard[];
  jumpBackIn: GenericCard[];
  sections: HomeSection[];
};
