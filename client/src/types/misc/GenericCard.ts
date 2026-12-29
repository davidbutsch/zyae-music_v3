import { Thumbnail } from ".";

export type GenericCard = {
  id: string;
  thumbnails: Thumbnail[];
  /** a saved genre's id is its params */
  type: "playlist" | "artist" | "album" | "track" | "genre";
  title: string;
  sub: string;
  isExplicit?: boolean;
  /** saved items only: when the user last played it (ISO date) */
  lastPlayedAt?: string;
  /** saved playlists only: how many tracks it has */
  trackCount?: number;
  /** search tracks only: who it is by and where it is from (for its options menu) */
  artists?: { name: string; id: string | null }[];
  album?: { title: string; id: string };
};
