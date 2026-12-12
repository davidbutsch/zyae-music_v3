import {
  AccessControlList,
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
 * How a playlist's cover is made (see shared/services/covers): from its songs' art
 * ("tracks": the user's own playlists), or drawn for a mix, a radio or the New
 * Releases mix ("newReleases"). Playlists
 * without one keep the cover they were made with (Saved Tracks, YouTube playlists).
 */
export type PlaylistCoverInfo = {
  kind: "tracks" | "mix" | "radio" | "newReleases" | "gradient" | "discover";
  /** what the current cover was made from, to redraw it only when that changes */
  key?: string;
};

/** What makes a playlist a radio: the song it starts from, and who it is for. */
export type PlaylistRadioInfo = {
  seedId: string;
  /** null: a plain radio, for listeners who are not signed in */
  userId: string | null;
  /** when its songs were chosen */
  builtAt: Date;
  /** when it was last started or shown on a home page (old unused radios are deleted) */
  usedAt: Date;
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
  tracks: Track[];
  compressed?: boolean;
  permissions: AccessControlList<PlaylistAccessOptions>;
  cover?: PlaylistCoverInfo;
  radio?: PlaylistRadioInfo;
};

export type ResponsePlaylist = PartialBy<Playlist, "permissions"> & {
  userAccess: PlaylistAccessOptions[];
};
