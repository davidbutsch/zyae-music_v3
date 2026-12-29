import { AlbumCard } from "../albums";
import { PlaylistCard } from "../playlists";
import { Thumbnail } from "../misc";
import { Track } from "../tracks";

/** One of the playlists YouTube Music features on a genre's page, with its artist line. */
export type FeaturedPlaylist = {
  id: string;
  title: string;
  thumbnails: Thumbnail[];
  /** the names under it (YouTube Music lists a few of its artists, without ids) */
  artists: string[];
};

export type Genre = {
  params: string;
  title: string;
  thumbnails: Thumbnail[];
  tracks: { id: string; results: Track[] };
  /** the genre page's music videos, kept as a playlist like its tracks */
  videos?: { id: string; results: Track[] };
  albums: AlbumCard[];
  playlists: PlaylistCard[];
  moods?: string[];
  /**
   * the artists YouTube Music lists on the genre's page (tracks, videos, albums and
   * featured playlists), with how often they turn up there: what genre mixes go by
   */
  artists?: { id: string; count: number }[];
  artistsAt?: Date;
  /** the featured playlists on its page, in YouTube Music's order (Discover is made from them) */
  featured?: FeaturedPlaylist[];
};
