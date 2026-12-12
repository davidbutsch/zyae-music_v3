import { AlbumCard } from "@/features/albums";
import { GenericCard, PaletteColor, Thumbnail } from "@/types";
import { PlaylistCard } from "@/features/playlists";
import { Track } from "@/features/tracks";
import { axios } from "@/libs/";
import { useQuery } from "@tanstack/react-query";

/** A radio as the home page shows it: its cover, main artists and first songs. */
export type HomeRadio = {
  id: string;
  title: string;
  thumbnails: Thumbnail[];
  palette: PaletteColor[];
  trackCount: number;
  artists: string[];
  tracks: Track[];
  /** the song it starts from */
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
      type: "discover";
      /** "Discover Hip-Hop" */
      title: string;
      /** the genre's params, for its page */
      params: string;
      /** tuned playlists, then artists */
      items: GenericCard[];
    }
  | {
      type: "mood";
      /** the mood's name ("Sad") */
      title: string;
      params: string;
      playlists: PlaylistCard[];
    };

export type HomeFeed = {
  /** true while the user's first mixes are still being made */
  building: boolean;
  /** nothing to recommend from yet: the page asks for a few favourite artists */
  needsOnboarding: boolean;
  mixes: PlaylistCard[];
  jumpBackIn: GenericCard[];
  sections: HomeSection[];
};

export const getHomeFeed = (): Promise<HomeFeed> =>
  axios.get(`/home/feed/`).then((res) => res.data.data.feed);

export const useHomeFeed = () => {
  return useQuery({
    queryKey: ["homeFeed"],
    queryFn: getHomeFeed,
    // while the first mixes are being made, look again until they are there
    refetchInterval: (feed) => (feed?.building ? 15000 : false),
  });
};
