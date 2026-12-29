import {
  AccessControlList,
  MainstreamMeasure,
  Palette,
  PartialBy,
  Thumbnail,
  Track,
} from "@/types";

export type PlaylistAccessOptions =
  | "view"
  | "edit:metadata"
  | "edit:tracks"
  | "delete";

/**
 * How a playlist's cover is made (see shared/services/covers): from its tracks' art
 * ("tracks": the user's own playlists), or drawn for a mix, a radio or the New
 * Releases mix ("newReleases"), or a daily mood ("mood"). Playlists
 * without one keep the cover they were made with (Saved Tracks, YouTube playlists).
 */
export type PlaylistCoverInfo = {
  kind: "tracks" | "mix" | "radio" | "newReleases" | "gradient" | "discover" | "mood";
  /** what the current cover was made from, to redraw it only when that changes */
  key?: string;
};

/** What makes a playlist a radio: the track it starts from, and who it is for. */
export type PlaylistRadioInfo = {
  seedId: string;
  /** null: a plain radio, for listeners who are not signed in */
  userId: string | null;
  /** when its tracks were chosen */
  builtAt: Date;
  /** when it was last started or shown on a home page (old unused radios are deleted) */
  usedAt: Date;
  /** RADIO_VERSION when its tracks were chosen (missing: before there was one) */
  version?: number;
  /**
   * How mainstream its tracks came out, beside YouTube's plain radio for the same track
   * (the seed left out of both): to compare changes to the recommendations.
   */
  mainstream?: { radio: MainstreamMeasure; youtube: MainstreamMeasure };
};

export type Playlist = {
  id: string;
  title: string;
  description?: string;
  palette: Palette;
  author: {
    name: string;
    id: string | null;
  };
  year: string;
  trackCount: number;
  duration: string;
  thumbnails: Thumbnail[];
  /**
   * The art across the top of its page on phones, when it has its own (generated
   * playlists: the cover without its words, laid out for the page); else the cover.
   */
  banner?: string;
  tracks: Track[];
  compressed?: boolean;
  permissions: AccessControlList<PlaylistAccessOptions>;
  cover?: PlaylistCoverInfo;
  radio?: PlaylistRadioInfo;
};

export type ResponsePlaylist = PartialBy<Playlist, "permissions"> & {
  userAccess: PlaylistAccessOptions[];
};
