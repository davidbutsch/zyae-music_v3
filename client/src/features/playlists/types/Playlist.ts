import { AccessControlList, Palette, PartialBy, Thumbnail } from "@/types";

import { Track } from "@/features/tracks";

export type PlaylistAccessOptions =
  | "view"
  | "edit:metadata"
  | "edit:tracks"
  | "delete";

/** TEMP: how mainstream a list of tracks is (see MainstreamMeter) */
export type MainstreamMeasure = {
  tracks: number;
  withViews: number;
  medianViews: number | null;
  hits: number | null;
  deepCuts: number | null;
  newArtists: number | null;
  /** missing on radios made before it was measured */
  notFromYoutube?: number | null;
};

export type Playlist = {
  id: string;
  title: string;
  description?: string;
  palette: Palette;
  // missing for some of YouTube's playlists (see the server's getPlaylist)
  author?: {
    name: string;
    id: string;
  };
  year: string;
  trackCount: number;
  duration: string;
  thumbnails: Thumbnail[];
  /** the art across the top of its page on phones, when it has its own */
  banner?: string;
  tracks: Track[];
  compressed?: boolean;
  permissions?: AccessControlList<PlaylistAccessOptions>;
  userAccess: PlaylistAccessOptions[];
  /** set on a radio: the track it is made from */
  radio?: {
    seedId: string;
    mainstream?: { radio: MainstreamMeasure; youtube: MainstreamMeasure };
  };
};

export type ResponsePlaylist = PartialBy<Playlist, "permissions"> & {
  userAccess: PlaylistAccessOptions[];
};
