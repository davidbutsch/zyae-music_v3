import { AlbumCard } from "@/features/albums";
import { GenericCard, PaletteColor, Thumbnail } from "@/types";
import { PlaylistCard } from "@/features/playlists";
import { Track } from "@/features/tracks";
import { axios } from "@/libs/";
import { store } from "@/stores";
import { useQuery } from "@tanstack/react-query";

/** A radio as the home page shows it: its cover, main artists and first tracks. */
export type HomeRadio = {
  id: string;
  title: string;
  thumbnails: Thumbnail[];
  palette: PaletteColor[];
  trackCount: number;
  artists: string[];
  tracks: Track[];
  /** the track it starts from */
  seed?: Track;
};

/** A section after the mixes and "Jump back in"; the server orders them for the day. */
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
      /** the artist's music videos playlist: "More" goes there */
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

export type HomeFeed = {
  /** true while the user's first mixes are still being made */
  building: boolean;
  /** nothing to recommend from yet: the page asks for a few favourite artists */
  needsOnboarding: boolean;
  mixes: PlaylistCard[];
  /** the user's liked tracks grouped by sound, a playlist of new tracks each (daily) */
  dailyMoods: PlaylistCard[];
  jumpBackIn: GenericCard[];
  sections: HomeSection[];
};

/**
 * The server leaves out the videos already played, but a listen is only recorded once
 * the player moves on: the one playing now is left out here too (when the feed is
 * fetched, so a card does not vanish as it is clicked).
 */
const withoutPlaying = (feed: HomeFeed): HomeFeed => {
  const { queue, activeQueueIndex } = store.getState().player;
  const playing = queue[activeQueueIndex]?.id;
  if (!playing) return feed;
  return {
    ...feed,
    sections: feed.sections.flatMap((section): HomeSection[] => {
      if (section.type != "artistVideos") return [section];
      const tracks = section.tracks.filter((track) => track.id != playing);
      return tracks.length ? [{ ...section, tracks }] : [];
    }),
  };
};

export const getHomeFeed = (): Promise<HomeFeed> =>
  axios.get(`/home/feed/`).then((res) => withoutPlaying(res.data.data.feed));

export const useHomeFeed = () => {
  return useQuery({
    queryKey: ["homeFeed"],
    queryFn: getHomeFeed,
    // while the first mixes are being made, look again until they are there
    refetchInterval: (feed) => (feed?.building ? 15000 : false),
  });
};
