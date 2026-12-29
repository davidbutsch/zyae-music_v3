import { Palette, Thumbnail } from "../misc";

export type Track = {
  id: string;
  title: string;
  thumbnails: Thumbnail[];
  duration?: string;
  artists: {
    name: string;
    id: string | null;
  }[];
  album?: {
    title: string;
    id: string;
  };
  palette?: Palette;
  isAvailable?: boolean;
  isExplicit?: boolean;
  /**
   * YouTube's play count, as a radio or list shows it ("1.2M" → 1200000): how
   * mainstream a track is. Missing where the source has none.
   */
  views?: number;
};
